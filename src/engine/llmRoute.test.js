// The LLM step, with a mocked fetch: no live calls in vitest. The LLM only interprets; the rules decide.
import { describe, it, expect, vi } from 'vitest';
import { llmStep, planLlm, llmModeOf } from './llmRoute.js';
import { reduce, currentField } from './flow.js';
import { stateAt } from '../e2e/driver.js';
import { checkReply, evidenceFound, percentiles } from '../lib/llmInterpret.js';
import { FORMS, getForm } from '../forms/index.js';

const answer = (text) => ({ type: 'ANSWER', alternatives: [text], via: 'voice' });
/** A fetch that answers every request with this reply (or throws / hangs), and counts its calls. */
function mockFetch(reply, { status = 200, fail = null, hang = false } = {}) {
  return vi.fn((url, init) => {
    if (fail) return Promise.reject(new Error(fail));
    if (hang) {
      return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    return Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(reply) });
  });
}
const step = async (state, text, fetchImpl, opts = {}) => {
  const s = llmStep(state, answer(text), { fetchImpl, ...opts });
  return s ? s.promise : null;
};
const rekyc = getForm(FORMS, 'rekyc');
const fieldOf = (id) => rekyc.fields.find((f) => f.id === id);

describe('the LLM is never called', () => {
  it('for keypad fields (customer ID, PAN)', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    const state = stateAt('customer_id');
    expect(llmStep(state, { type: 'ANSWER', alternatives: ['12345678'], via: 'keypad' }, { fetchImpl })).toBeNull();
    expect(llmStep(state, answer('एक दो तीन चार पांच छह सात आठ'), { fetchImpl })).toBeNull();
    expect(llmModeOf(fieldOf('pan'))).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('for a spoken ID number (scrubbed), even at an LLM-first question', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    const state = stateAt('id_doc');
    expect(llmStep(state, answer('आधार है, नंबर 1234 5678 9012'), { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('for universal commands', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    const state = stateAt('occupation');
    for (const said of ['दोहराओ', 'पीछे', 'मदद', 'रुको', 'नया फ़ॉर्म']) expect(llmStep(state, answer(said), { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('for the clarifying follow-up "महीने का या साल का?" (band_period)', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    let state = stateAt('income');
    state = reduce(state, answer('पचास हज़ार')); // under one lakh, no period: the rules ask
    expect(state.clarify?.fieldId).toBe('income');
    expect(llmStep(state, answer('महीने का'), { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('at the read-back, before a form is chosen, or with a button tap', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    const asked = stateAt('occupation');
    const confirm = reduce(asked, answer('रिटायर'));
    expect(confirm.step).toBe('confirm');
    expect(llmStep(confirm, answer('हाँ जी'), { fetchImpl })).toBeNull();
    expect(llmStep({ ...asked, phase: 'choose_form' }, answer('केवाईसी'), { fetchImpl })).toBeNull();
    expect(llmStep(asked, { type: 'ANSWER', alternatives: ['option:retired'], via: 'button' }, { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rules first: a name, mobile or gender the rules understand', async () => {
    const fetchImpl = mockFetch({ status: 'ok' });
    expect(llmStep(stateAt('name'), answer('रामप्रसाद वर्मा'), { fetchImpl })).toBeNull();
    expect(llmStep(stateAt('gender'), answer('पुरुष'), { fetchImpl })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    // …and only when they don't, the LLM is asked
    expect(planLlm(stateAt('gender'), answer('जी मैं तो मर्द हूँ भाई साहब ये तो दिख रहा है'))).toBeNull(); // मर्द: the rules know it
  });
});

describe('rules first: the LLM is asked only when the rules fail or are unsure', () => {
  const asked = (id, said) => planLlm(stateAt(id), answer(said));
  it('sure -> no call', () => {
    expect(asked('place', 'मेरा गांव बलेवा है')).toBeNull();
    expect(asked('occupation', 'रिटायर हो गया जी')).toBeNull();
    expect(asked('id_doc', 'वोटर आईडी')).toBeNull();
    expect(asked('income', 'दो लाख')).toBeNull();
    expect(asked('changed', 'हाँ')).toBeNull();
    expect(asked('changed', 'नहीं')).toBeNull();
  });
  it('unsure -> a call, with the reason', () => {
    expect(asked('id_doc', 'भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है')?.reason).toBe('a negation word');
    expect(asked('id_doc', 'आधार और वोटर आईडी')?.reason).toBe('rules failed');
    expect(asked('income', '1 लाख से 1.25 लाख')?.reason).toMatch(/2\+ numbers|range/);
    expect(asked('income', 'महीने का दस हज़ार')?.reason).toBe('a period word');
    expect(asked('income', 'तीन लाख नहीं, चार लाख')?.reason).toBeTruthy();
    expect(asked('changed', 'पता तो बदला है पर मोबाइल वही रहेगा जी')?.reason).toBe('not a plain yes or no');
    expect(asked('place', 'वो जो पुराना मंदिर वाला गांव है बलेवा')?.reason).toBeTruthy();
  });
});

describe('an LLM reply is checked before it is used', () => {
  const VOTER = 'भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है';

  it('a good reply: the rules read "option:voter", tagged tier 2', async () => {
    const fetchImpl = mockFetch({ status: 'ok', value: 'voter', evidence: 'हाँ वोटर आईडी है' });
    const action = await step(stateAt('id_doc'), VOTER, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(action).toMatchObject({ type: 'ANSWER', alternatives: ['option:voter'], heardAs: VOTER, tier: 2, llmVerdict: 'validated' });
    const after = reduce(stateAt('id_doc'), action);
    expect(after.pending).toMatchObject({ value: 'voter' });
  });

  it('evidence that is not in the transcript: rejected, the original answer goes to the rules', async () => {
    const fetchImpl = mockFetch({ status: 'ok', value: 'passport', evidence: 'पासपोर्ट है' });
    const action = await step(stateAt('id_doc'), VOTER, fetchImpl);
    expect(action).toMatchObject({ alternatives: [VOTER], tier: 1, llmVerdict: 'rejected:evidence_not_in_transcript' });
  });

  it('missing evidence: rejected', async () => {
    const action = await step(stateAt('id_doc'), VOTER, mockFetch({ status: 'ok', value: 'voter' }));
    expect(action).toMatchObject({ alternatives: [VOTER], tier: 1, llmVerdict: 'rejected:evidence_not_in_transcript' });
  });

  it('an option the field does not have: rejected', async () => {
    const action = await step(stateAt('id_doc'), VOTER, mockFetch({ status: 'ok', value: 'pan_card', evidence: 'वोटर आईडी है' }));
    expect(action).toMatchObject({ tier: 1, llmVerdict: 'rejected:not_an_option' });
  });

  it('a place with words the person never said: rejected', async () => {
    const said = 'वो जो पुराना मंदिर वाला गांव है बलेवा';
    const action = await step(stateAt('place'), said, mockFetch({ status: 'ok', value: 'बलेवा गुरुग्राम', evidence: 'गांव है बलेवा' }));
    expect(action).toMatchObject({ alternatives: [said], tier: 1, llmVerdict: 'rejected:words_not_said' });
  });

  it('village and city: a long answer is "unsure", so the LLM reads it and the rules read it back', async () => {
    const said = 'मेरा गांव बलेवा है और शहर गुरुग्राम है';
    const action = await step(stateAt('p_city'), said, mockFetch({ status: 'ok', value: 'बलेवा, गुरुग्राम', evidence: 'गांव बलेवा है और शहर गुरुग्राम' }));
    expect(action).toMatchObject({ tier: 2, llmVerdict: 'validated', llmReason: 'longer than 4 words' });
    expect(reduce(stateAt('p_city'), action).pending).toMatchObject({ value: 'BALEWA, GURUGRAM' });
  });

  it('ambiguous, invalid JSON, a server error: the rules, with no error shown', async () => {
    for (const [reply, opts, verdict] of [
      [{ status: 'ambiguous' }, {}, 'ambiguous'],
      [{ nonsense: true }, {}, 'error:invalid_json'],
      [{ status: 'error', error: 'gemini_500' }, { status: 502 }, 'error:http_502'],
    ]) {
      const action = await step(stateAt('occupation'), 'खेती नहीं, रिटायर हो गया जी', mockFetch(reply, opts));
      expect(action).toMatchObject({ alternatives: ['खेती नहीं, रिटायर हो गया जी'], tier: 1, llmVerdict: verdict, llmReason: 'a negation word' });
    }
  });

  it('a network error and a timeout fall back to the rules', async () => {
    const offline = await step(stateAt('occupation'), 'खेती नहीं, रिटायर हो गया जी', mockFetch(null, { fail: 'offline' }));
    expect(offline).toMatchObject({ alternatives: ['खेती नहीं, रिटायर हो गया जी'], tier: 1, llmVerdict: 'error:network' });
    const slow = await step(stateAt('occupation'), 'खेती नहीं, रिटायर हो गया जी', mockFetch(null, { hang: true }), { timeoutMs: 30 });
    expect(slow).toMatchObject({ alternatives: ['खेती नहीं, रिटायर हो गया जी'], tier: 1, llmVerdict: 'error:timeout' });
    // and the reducer then reads the original words as before
    expect(reduce(stateAt('occupation'), slow).pending).toMatchObject({ value: 'retired' });
  });

  it('handoff: the staff handoff (the help command)', async () => {
    const action = await step(stateAt('dob'), 'पता नहीं कब पैदा हुआ, कार्ड में देख लो', mockFetch({ status: 'handoff', reason: 'defer_to_card' }));
    expect(action).toMatchObject({ type: 'COMMAND', command: { type: 'help' }, tier: 2, llmVerdict: 'handoff:defer_to_card' });
    const after = reduce(stateAt('dob'), action);
    expect(after.typedOpen).toBe(true);
    expect(after.turn.listen).toBe(false);
  });
});

describe('income: the LLM reads the amount, our rules give the bracket', () => {
  it('a range with a decimal: 1 लाख से 1.25 लाख -> 1-3 LAC by our brackets', async () => {
    const said = '1 लाख से 1.25 लाख';
    const action = await step(stateAt('income'), said, mockFetch({ status: 'ok', amount: 125000, period: 'year', is_range: true, min: 100000, max: 125000, evidence: '1 लाख से 1.25 लाख' }));
    expect(action).toMatchObject({ tier: 2, alternatives: ['100000 से 125000 साल का'] });
    expect(reduce(stateAt('income'), action).pending).toMatchObject({ value: '1_3l' });
  });

  it('per month: our period rule makes it yearly (12000 a month -> 1,44,000 -> 1-3 LAC)', async () => {
    const said = 'पेंशन बारह हज़ार आती है हर महीने';
    const action = await step(stateAt('income'), said, mockFetch({ status: 'ok', amount: 12000, period: 'month', is_range: false, evidence: 'पेंशन बारह हज़ार आती है हर महीने' }));
    expect(action.tier).toBe(2);
    expect(reduce(stateAt('income'), action).pending).toMatchObject({ value: '1_3l' });
  });

  it('a bracket instead of an amount is never taken', async () => {
    const action = await step(stateAt('income'), 'दो लाख साल का', mockFetch({ status: 'ok', value: '1_3l', evidence: 'दो लाख' }));
    expect(action).toMatchObject({ tier: 1, llmVerdict: 'rejected:bad_amount' });
  });

  it('an amount our reader disagrees with (invented digits) is rejected', async () => {
    const action = await step(stateAt('income'), 'दो लाख साल का', mockFetch({ status: 'ok', amount: 900000, period: 'year', is_range: false, evidence: 'दो लाख' }));
    expect(action).toMatchObject({ tier: 1, llmVerdict: 'rejected:amount_not_said' });
  });

  it('no period said and under one lakh: the rules still ask "महीने का या साल का?"', async () => {
    const said = 'पचास हज़ार';
    const action = await step(stateAt('income'), said, mockFetch({ status: 'ok', amount: 50000, period: 'unknown', is_range: false, evidence: 'पचास हज़ार' }));
    expect(action).toMatchObject({ alternatives: [said], tier: 1 });
    expect(reduce(stateAt('income'), action).clarify?.fieldId).toBe('income');
  });
});

describe('pure helpers', () => {
  it('evidence is matched word by word, spelling-insensitive', () => {
    expect(evidenceFound('गांव बलेवा', 'मेरा गाँव बलेवा है')).toBe(true);
    expect(evidenceFound('बलेवा गांव', 'मेरा गाँव बलेवा है')).toBe(false);
    expect(evidenceFound('', 'कुछ')).toBe(false);
  });

  it('multi-select: a list of options becomes options:a,b', () => {
    const field = fieldOf('source_funds');
    expect(checkReply({ status: 'ok', value: ['salary_pension', 'agriculture'], evidence: 'पेंशन और खेती' }, { field, transcript: 'पेंशन और खेती से' })).toEqual({
      ok: true,
      alternatives: ['options:salary_pension,agriculture'],
    });
  });

  it('the address-change question', () => {
    const field = fieldOf('changed');
    expect(checkReply({ status: 'ok', value: 'yes', evidence: 'घर बदल लिया' }, { field, transcript: 'घर बदल लिया' }).alternatives).toEqual(['हाँ, पता बदला है']);
    expect(currentField(stateAt('changed')).id).toBe('changed');
  });

  it('p50 / p95', () => {
    expect(percentiles([100, 200, 300, 400, 1000])).toEqual({ n: 5, p50: 300, p95: 1000 });
    expect(percentiles([])).toBeNull();
  });
});
