import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DEMOS, getDemo, stepOf } from './scripts.js';
import { withDemo, DEMO_LEAD_MS, DEMO_TYPE_MS, DEMO_AFTER_MS } from './demoSpeech.js';
import { initialState, reduce, currentField } from '../engine/flow.js';
import { FORMS, getForm, usesKeypad } from '../forms/index.js';
import { printRows, printPages, assertPrintable } from '../print/layout.js';

const NOW = new Date(2026, 10, 29, 10, 0).getTime();

/**
 * Play a demo through the reducer the way the app does: a spoken step is only given when the turn listens,
 * a keypad step only when the keypad is open. Returns every state along the way.
 */
function playDemo(demo) {
  let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true });
  const states = [state];
  demo.steps.map(stepOf).forEach((step, i) => {
    const where = `step ${i + 1} ${JSON.stringify(step)} in phase ${state.phase}`;
    if (step.keypad) {
      expect(usesKeypad(currentField(state)) && state.step === 'ask', where).toBe(true);
      state = reduce(state, { type: 'ANSWER', alternatives: [step.keypad], via: 'keypad' });
    } else {
      expect(state.turn?.listen, where).toBe(true);
      state = reduce(state, { type: 'ANSWER', alternatives: [step.say], via: 'voice' });
    }
    states.push(state);
  });
  return states;
}

describe('demo scripts drive the real engine', () => {
  for (const demo of DEMOS) {
    it(`${demo.id}: every step lands where the app listens, and the demo ends on the filled, printed form`, () => {
      const states = playDemo(demo);
      expect(states.some((s) => s.phase === 'review')).toBe(true);
      expect(states.some((s) => s.turn?.print)).toBe(true);
      expect(states.at(-1).phase).toBe('printed'); // shown with a Print button, not cleared at once
      expect(Object.keys(states.at(-1).values).length).toBeGreaterThan(3);
      // The printed form has no Devanagari anywhere.
      const review = states.find((s) => s.phase === 'review');
      expect(() => assertPrintable(printRows(getForm(FORMS, review.formId), review.values, NOW))).not.toThrow();
    });
  }

  it('withdrawal: a misheard name is corrected and a nine-digit mobile number is rejected (the video moments)', () => {
    const states = playDemo(getDemo('withdrawal'));
    const misheard = states.findIndex((s) => s.pending?.value === 'RAMESH KUMAR VERMA');
    expect(misheard).toBeGreaterThan(0);
    expect(states[misheard + 1]).toMatchObject({ step: 'ask', fieldId: 'name', attempts: 1, pending: null });
    expect(states.some((s) => s.fieldId === 'mobile' && s.notice?.hi === 'मोबाइल नंबर में दस अंक होने चाहिए, आपने नौ बोले।')).toBe(true);

    const review = states.find((s) => s.phase === 'review');
    const values = Object.fromEntries(Object.entries(review.values).map(([id, v]) => [id, v.value]));
    expect(values).toEqual({ name: 'RAMESH KUMAR SHARMA', account: '123456789012', amount: 7500, mobile: '9876543210' });
  });
});

it('fd: a below-minimum amount is rejected, and the whole form is filled in capitals', () => {
  const states = playDemo(getDemo('fd'));
  expect(states.some((s) => s.fieldId === 'amount' && s.notice?.hi === 'कम से कम एक हज़ार रुपये होने चाहिए।')).toBe(true);
  // The rambling address: read back as two parts, the gali skipped, and printed as one line.
  expect(states.some((s) => s.turn?.say?.hi === 'आपने कहा: मकान नंबर 414, गाँव बलेवा। सही है?')).toBe(true);
  const printed = printRows(getForm(FORMS, 'fd'), states.find((s) => s.phase === 'review').values, NOW).flat();
  expect(printed.find((c) => c.id === 'address_line').text).toBe('HOUSE NO 414, VILLAGE BALEVA, DISTRICT SITAPUR');
  const review = states.find((s) => s.phase === 'review');
  const values = Object.fromEntries(Object.entries(review.values).map(([id, v]) => [id, v.display]));
  expect(values).toEqual({
    name: 'SUNITA DEVI SHARMA', dob: '15/03/1958', gender: 'FEMALE', mobile: '98765 43210',
    house: '414', gali: '', village: 'BALEVA', district: 'SITAPUR', pin: '261001',
    account: '1234 5678 9012', amount: '₹50,000', period: '24 MONTHS', nominee: 'SITA DEVI', relation: 'DAUGHTER',
  });
});

it('rekyc: keypad for the customer ID and PAN, an amount in its band, and no address asked when nothing changed', () => {
  const states = playDemo(getDemo('rekyc'));
  const review = states.find((s) => s.phase === 'review');
  const v = Object.fromEntries(Object.entries(review.values).map(([id, e]) => [id, e.value]));
  expect(v).toMatchObject({
    customer_id: '123456789', name: 'RAMPRASAD VERMA', relative_name: 'SHIVPRASAD VERMA', relation: 'so', gender: 'male',
    has_pan: 'yes', pan: 'ABCDE1234F', id_doc: 'aadhaar', occupation: 'retired', source_funds: ['salary_pension'],
    income: 'lt50k', residence: 'ancestral', changed: 'no', place: 'SITAPUR',
  });
  // No address question was ever asked.
  expect(states.some((s) => /^(p_|m_)|^mobile$|^same_address$/.test(s.fieldId || ''))).toBe(false);
  const { pages } = printPages(getForm(FORMS, 'rekyc'), review.values, NOW);
  expect(pages).toHaveLength(2);
  const cells = pages.flatMap((p) => p.rows.flat());
  expect(cells.find((c) => c.id === 'change').options[0]).toEqual({ label: 'THERE IS NO CHANGE IN MY MAILING/PERMANENT ADDRESS/CONTACT NUMBER', ticked: true });
  expect(cells.find((c) => c.id === 'form60').options[0].ticked).toBe(false);
  expect(cells.find((c) => c.id === 'income').options.find((o) => o.ticked).label).toBe('<50,000');
  expect(cells.find((c) => c.id === 'p_city').boxes.join('')).toBe(''); // the address section stays blank
});

describe('withDemo', () => {
  let real;
  let speech;
  beforeEach(() => {
    vi.useFakeTimers();
    real = {
      speak: vi.fn(async () => 'end'),
      listen: vi.fn(async () => ({ type: 'result', alternatives: ['from the mic'] })),
      cancelSpeech: vi.fn(),
      cancelListening: vi.fn(),
      canListen: () => false,
    };
    speech = withDemo(real, { setTimeout, clearTimeout });
  });
  afterEach(() => vi.useRealTimers());

  const fullAnswer = (words) => DEMO_LEAD_MS + DEMO_TYPE_MS + DEMO_AFTER_MS + words; // a little slack per word

  it('is the real speech outside a demo', async () => {
    await expect(speech.listen({ lang: 'hi-IN' })).resolves.toEqual({ type: 'result', alternatives: ['from the mic'] });
    expect(real.listen).toHaveBeenCalledWith({ lang: 'hi-IN' });
    expect(speech.demo.active()).toBe(false);
  });

  it('"hears" the next scripted answer, word by word in the live transcript, without the mic', async () => {
    const onStep = vi.fn();
    speech.demo.start(['हिंदी', { say: 'रमेश कुमार वर्मा', note: { hi: 'नोट', en: 'note' } }], { onStep });
    const interim = [];
    speech.listen({ onInterim: (text) => interim.push(text) }).then((r) => interim.push(r));
    await vi.advanceTimersByTimeAsync(fullAnswer(1));
    expect(interim.at(-1)).toEqual({ type: 'result', alternatives: ['हिंदी'] });

    const heard = speech.listen({ onInterim: (text) => interim.push(text) });
    await vi.advanceTimersByTimeAsync(fullAnswer(3));
    await expect(heard).resolves.toEqual({ type: 'result', alternatives: ['रमेश कुमार वर्मा'] });
    expect(interim.slice(-3)).toEqual(['रमेश', 'रमेश कुमार', 'रमेश कुमार वर्मा']);
    expect(real.listen).not.toHaveBeenCalled();
    expect(onStep).toHaveBeenLastCalledWith({ say: 'रमेश कुमार वर्मा', note: { hi: 'नोट', en: 'note' } }, 2, 2);
  });

  it('a new turn cancels a scripted answer, and the same answer is given at the next listen', async () => {
    speech.demo.start(['हाँ', 'नहीं']);
    const first = speech.listen();
    await vi.advanceTimersByTimeAsync(DEMO_LEAD_MS + 10);
    speech.cancelAll();
    await vi.advanceTimersByTimeAsync(fullAnswer(1));
    await expect(first).resolves.toEqual({ type: 'cancelled' });
    expect(real.cancelSpeech).toHaveBeenCalled();

    const again = speech.listen();
    await vi.advanceTimersByTimeAsync(fullAnswer(1));
    await expect(again).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('keypad steps are taken by the app, not heard; the demo ends after the last step', async () => {
    const onEnd = vi.fn();
    speech.demo.start([{ keypad: '1234' }], { onEnd });
    expect(speech.demo.peek()).toEqual({ keypad: '1234' });
    expect(speech.demo.take()).toEqual({ keypad: '1234' });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(speech.demo.active()).toBe(false);
    // After the script: silence, never the real mic (no permission prompt for a judge without a mic)…
    expect((await speech.listen()).error.code).toBe('no-speech');
    expect(real.listen).not.toHaveBeenCalled();
    // …until a real session starts.
    speech.demo.clear();
    await speech.listen();
    expect(real.listen).toHaveBeenCalledTimes(1);
  });

  it('stop() ends a demo early and cancels a scripted answer in progress', async () => {
    const onEnd = vi.fn();
    speech.demo.start(['हिंदी', 'हाँ'], { onEnd });
    const heard = speech.listen();
    speech.demo.stop();
    await vi.advanceTimersByTimeAsync(fullAnswer(1));
    await expect(heard).resolves.toEqual({ type: 'cancelled' });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(speech.demo.peek()).toBeNull();
  });
});
