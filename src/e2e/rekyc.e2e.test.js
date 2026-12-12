// End-to-end: the WHOLE Re-KYC form, every answer sent the way the Inspector's typed transcript sends it
// (an ANSWER with via 'voice', exactly like a Chrome result), then the printed values checked.
// The answers are the owner's real test of 12 Dec that failed. Run alone: npx vitest run src/e2e
import { describe, it, expect } from 'vitest';
import { initialState, reduce, currentField } from '../engine/flow.js';
import { FORMS, getForm, usesKeypad } from '../forms/index.js';
import { printRows, assertPrintable } from '../print/layout.js';

const NOW = new Date(2026, 11, 12, 10, 0).getTime();

// What the person says (or taps on the keypad) for each question, by field id.
export const ANSWERS = {
  customer_id: { keypad: '12345678' },
  name: 'रामप्रसाद वर्मा',
  relative_name: 'श्याम लाल वर्मा',
  relation: 'बेटा',
  dob: '15 अगस्त 1958',
  gender: 'पुरुष',
  has_pan: 'नहीं',
  id_doc: 'भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है',
  occupation: 'रिटायर',
  source_funds: 'पेंशन',
  income: '1 लाख से 1.25 लाख',
  residence: 'अपना',
  changed: 'हाँ पता बदला है',
  p_house: 'मकान नंबर 12',
  p_gali: 'नहीं है',
  p_landmark: 'मंदिर के पास',
  p_city: 'मेरा गांव बलेवा है और शहर गुरुग्राम है',
  p_pin: '122001',
  p_state: 'हरियाणा',
  mobile: '98765 43210',
  same_address: 'हाँ',
  place: 'मेरा गांव बलेवा है',
};

/** Fill the whole form; returns { state, log } with one line per turn. */
export function runRekyc(answers = ANSWERS, { maxTurns = 200 } = {}) {
  const log = [];
  let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true });
  const say = (text) => {
    log.push(`${state.phase}${state.fieldId ? `:${state.fieldId}` : ''}${state.step === 'confirm' ? ' (confirm)' : ''}  <- ${text}`);
    state = reduce(state, { type: 'ANSWER', alternatives: [text], via: 'voice' });
  };
  for (let turn = 0; turn < maxTurns && !['review', 'printed', 'idle'].includes(state.phase); turn++) {
    if (state.phase === 'language') say('हिंदी');
    else if (state.phase === 'consent') say('हाँ');
    else if (state.phase === 'choose_form') say('री केवाईसी');
    else if (state.step === 'confirm') say('हाँ');
    else {
      const field = currentField(state);
      const answer = answers[field.id];
      if (answer === undefined) throw new Error(`No answer for field ${field.id}; log:\n${log.join('\n')}`);
      if (usesKeypad(field)) {
        log.push(`field:${field.id}  <- keypad ${answer.keypad}`);
        state = reduce(state, { type: 'ANSWER', alternatives: [answer.keypad], via: 'keypad' });
      } else say(answer);
      if (state.phase === 'field' && state.fieldId === field.id && state.step === 'ask') {
        throw new Error(`${field.id} was asked again (${state.notice?.hi}); log:\n${log.join('\n')}`);
      }
    }
  }
  return { state, log };
}

/** The printed cells as { id: text } (boxes joined back into text), plus the ticked options of tick cells. */
export function printedValues(state) {
  const rows = printRows(getForm(FORMS, 'rekyc'), state.values, NOW);
  assertPrintable(rows);
  const out = {};
  for (const cell of rows.flat()) {
    if (cell.style === 'text') continue;
    if (cell.options) out[cell.id] = cell.options.filter((o) => o.ticked).map((o) => o.label).join(' + ');
    else out[cell.id] = cell.text;
  }
  return out;
}

describe('Re-KYC end to end (owner test, 12 Dec)', () => {
  const { state, log } = runRekyc();

  it('reaches the review screen without a single re-ask', () => {
    expect(state.phase, log.join('\n')).toBe('review');
  });

  it('asks the address section after "हाँ पता बदला है", house → city → PIN → state → mobile', () => {
    const asked = log.filter((l) => l.startsWith('field:') && !l.includes('(confirm)')).map((l) => l.split(/[: ]/)[1]);
    const wanted = ['p_house', 'p_gali', 'p_landmark', 'p_city', 'p_pin', 'p_state', 'mobile'];
    const order = asked.filter((id) => wanted.includes(id));
    expect(order, log.join('\n')).toEqual(['p_house', 'p_gali', 'p_landmark', 'p_city', 'p_pin', 'mobile']);
  });

  it('stores the owner\'s answers correctly', () => {
    const v = state.values;
    expect(v.place?.value).toBe('BALEWA');
    expect(v.p_city?.value).toBe('BALEWA, GURUGRAM');
    expect(v.p_state).toMatchObject({ value: 'HARYANA', via: 'pin' }); // from PIN 122001, not asked
    expect(v.income?.value).toBe('1_3l');
    expect(v.id_doc?.value).toBe('voter');
    expect(v.changed?.value).toBe('yes');
  });

  it('prints them: BALEWA, BALEWA, GURUGRAM, HARYANA, 1-3 LAC ticked, Voter ID ticked', () => {
    const printed = printedValues(state);
    expect(printed.place).toBe('BALEWA');
    expect(printed.p_city).toBe('BALEWA, GURUGRAM');
    expect(printed.p_state).toBe('HARYANA');
    expect(printed.p_pin).toBe('122001');
    expect(printed.income).toMatch(/^1-3 LAC$/i);
    expect(printed.id_doc).toMatch(/VOTER/i);
  });
});

describe('Re-KYC end to end: other ways of saying the same thing', () => {
  it.each(['पता बदला है', 'घर बदल लिया', 'हाँ बदला', 'हां जी पता बदल गया', 'हाँ'])('"%s" opens the address section', (changed) => {
    const { state, log } = runRekyc({ ...ANSWERS, changed });
    expect(state.values.changed?.value, log.join('\n')).toBe('yes');
    expect(state.values.p_city?.value).toBe('BALEWA, GURUGRAM');
  });

  it.each(['नहीं', 'नहीं बदला', 'पता और मोबाइल दोनों वही हैं'])('"%s" skips it', (changed) => {
    const { state, log } = runRekyc({ ...ANSWERS, changed });
    expect(state.values.changed?.value, log.join('\n')).toBe('no');
    expect(state.values.p_house).toBeUndefined();
  });

  it.each(['1.25 लाख', 'एक पॉइंट दो पांच लाख', 'सवा लाख', '1 लाख से 1.25 लाख', 'एक लाख से सवा लाख'])('income "%s" -> 1-3 LAC', (income) => {
    const { state } = runRekyc({ ...ANSWERS, income });
    expect(state.values.income?.value).toBe('1_3l');
  });

  it('the place alone: "मेरा गांव बलेवा है" -> BALEWA', () => {
    const { state } = runRekyc({ ...ANSWERS, p_city: 'मेरा गांव बलेवा है' });
    expect(state.values.p_city?.value).toBe('BALEWA');
    expect(state.values.place?.value).toBe('BALEWA');
  });
});
