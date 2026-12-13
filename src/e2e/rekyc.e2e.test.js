// End-to-end: the WHOLE Re-KYC form, every answer sent the way the Inspector's typed transcript sends it
// (an ANSWER with via 'voice', exactly like a Chrome result), then the printed values checked.
// The answers are the owner's real test of 12 Dec that failed. Run alone: npm run test:e2e
import { describe, it, expect } from 'vitest';
import { ANSWERS, runRekyc, printedValues } from './driver.js';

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
