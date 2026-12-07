import { describe, it, expect } from 'vitest';
import { validate, validateBand, validatePan, validateYesNo, validateAccount, explainError } from './validators.js';
import { initialState, reduce } from '../engine/flow.js';
import { FORMS } from '../forms/index.js';
import { choiceOptions } from '../print/layout.js';

const BANDS = [
  { id: 'lt50k', label_en: '<50,000', label_hi: 'पचास हज़ार से कम', min: 0, max: 49999 },
  { id: '50k_1l', label_en: '50,000-1 Lac', label_hi: 'पचास हज़ार से एक लाख', min: 50000, max: 100000 },
  { id: '1_3l', label_en: '1-3 Lac', label_hi: 'एक से तीन लाख', min: 100001, max: 300000 },
  { id: 'gt15l', label_en: '>15 Lac', label_hi: 'पंद्रह लाख से ज़्यादा', min: 300001, max: null },
];

describe('validateYesNo', () => {
  it.each([['हाँ', 'yes'], ['जी बदला है', 'yes'], ['नहीं', 'no'], ['नहीं जी, वही है', 'no'], ['हाँ जी बदल गया', 'yes'], ['पता', null]])(
    '%s -> %s',
    (said, value) => {
      const result = validateYesNo(said);
      if (value) expect(result).toMatchObject({ ok: true, value, display: value.toUpperCase() });
      else expect(result).toMatchObject({ ok: false, error: { code: 'yesno_unclear' } });
    },
  );
  it('explains itself', () => expect(explainError({ code: 'yesno_unclear' })).toBe('कृपया हाँ या नहीं बोलिए।'));
});

describe('validateBand: a spoken amount goes in its income band', () => {
  it.each([
    ['चालीस हज़ार', 'lt50k'],
    ['पचास हज़ार', '50k_1l'],
    ['पचास हज़ार से कम', 'lt50k'],
    ['एक लाख', '50k_1l'],
    ['एक लाख से ज़्यादा', '1_3l'],
    ['डेढ़ लाख', '1_3l'],
    ['साल में करीब दो लाख रुपये', '1_3l'],
    ['बीस लाख', 'gt15l'],
    ['कुछ नहीं', 'lt50k'],
    ['option:1_3l', '1_3l'],
  ])('%s -> %s', (said, id) => expect(validateBand(said, BANDS)).toMatchObject({ ok: true, value: id }));

  it('reads the band back by its Hindi name and prints its English label', () => {
    expect(validateBand('चालीस हज़ार', BANDS)).toMatchObject({ display: '<50,000', speech: { hi: 'पचास हज़ार से कम', en: '<50,000' } });
  });

  it('asks again when there is no amount', () => {
    expect(validateBand('पता नहीं', BANDS)).toMatchObject({ ok: false, error: { code: 'band_unclear' } });
    expect(validateBand('option:nope', BANDS)).toMatchObject({ ok: false });
  });
});

describe('validatePan', () => {
  it('takes 5 letters, 4 digits, 1 letter, shown in groups and never read aloud', () => {
    expect(validatePan('abcde1234f')).toEqual({ ok: true, value: 'ABCDE1234F', display: 'ABCDE 1234 F', speech: null });
    expect(validatePan('ABCDE 1234 F').value).toBe('ABCDE1234F');
  });
  it.each(['ABCD1234F', 'ABCDE12345', '12345ABCDE', ''])('rejects %j', (bad) => expect(validatePan(bad).ok).toBe(false));
});

describe('option buttons and keypad ranges', () => {
  const choice = {
    type: 'choice',
    choices: [
      { id: 'owned', label_hi: 'अपना', label_en: 'Owned', keywords: [] },
      { id: 'rental', label_hi: 'किराए का', label_en: 'Rental/Leased', keywords: [] },
    ],
  };
  it('a tap sends the option id and always picks exactly that option', () => {
    expect(validate(choice, 'option:rental')).toMatchObject({ ok: true, value: 'rental', display: 'RENTAL/LEASED' });
  });
  it('a keypad field can set its own number of digits (customer ID)', () => {
    expect(validateAccount('123456789', { min: 6, max: 12 })).toMatchObject({ ok: true, value: '123456789' });
    expect(validateAccount('12345', { min: 6, max: 12 })).toMatchObject({ ok: false, error: { code: 'digits_length', min: 6, max: 12 } });
    expect(explainError({ code: 'digits_length', min: 6, max: 12 })).toBe('यह नंबर छह से बारह अंकों का होता है।');
    expect(validateAccount('12345').error.code).toBe('account_length'); // the account number keeps its message
  });
});

describe('a yes/no question is its own confirmation', () => {
  const form = {
    id: 'yn',
    title_en: 'YN',
    title_hi: 'YN',
    choice: { label_hi: 'टेस्ट', label_en: 'Test', keywords: ['test'] },
    fields: [
      { id: 'changed', type: 'yesno', confirm: false, required: true, label_en: 'Changed', label_hi: 'बदला', question_hi: 'बदला है?', question_en: 'Changed?', help_hi: 'हाँ या नहीं।', help_en: 'Yes or no.' },
      { id: 'name', type: 'name', required: true, label_en: 'Name', label_hi: 'नाम', question_hi: 'नाम?', question_en: 'Name?', help_hi: 'नाम।', help_en: 'Name.' },
    ],
    print: { title_en: 'YN', title_hi: 'YN', rows: [], signature_en: 'Sign', signature_hi: 'हस्ताक्षर' },
  };
  it('"नहीं" is stored at once and the next question is asked, with no read-back', () => {
    let state = reduce(initialState({ forms: [form] }), { type: 'START', now: 0, canListen: true });
    for (const a of ['हिंदी', 'हाँ', 'test', 'नहीं जी']) state = reduce(state, { type: 'ANSWER', alternatives: [a], via: 'voice' });
    expect(state).toMatchObject({ fieldId: 'name', step: 'ask', values: { changed: { value: 'no', display: 'NO' } } });
    expect(state.turn.say.hi).toMatch(/^ठीक है। नाम\?/);
  });
});

describe('address groups: the permanent and the mailing address stay apart', () => {
  const f = (id, slot, group) => ({ id, type: 'address_part', slot, group, required: false });
  const fields = [f('p_house', 'house', 'perm'), f('p_city', 'village', 'perm'), f('m_house', 'house', 'mail'), f('m_city', 'village', 'mail')];
  it('one answer fills the parts of its own address only', () => {
    const perm = validate(fields[0], 'घर नंबर 12 गांव बलेवा', { fields });
    expect(Object.keys(perm.entries)).toEqual(['p_house', 'p_city']);
    const mail = validate(fields[2], 'मकान 7 शहर लखनऊ', { fields });
    expect(Object.keys(mail.entries)).toEqual(['m_house', 'm_city']);
  });
});

describe('multiple choice: source of funds can tick several boxes', () => {
  const field = (id) => FORMS.find((f) => f.id === 'rekyc').fields.find((f) => f.id === id);
  it.each([
    ['पेंशन और खेती', ['salary_pension', 'agriculture']],
    ['पेंशन आती है, थोड़ी खेती भी', ['salary_pension', 'agriculture']],
    ['पेंशन', ['salary_pension']],
    ['ब्याज और किराया', ['investment']],
    ['option:business', ['business']],
  ])('%s -> %j', (said, ids) => expect(validate(field('source_funds'), said).value).toEqual(ids));

  it('reads all of them back, and prints a tick in each box', () => {
    const r = validate(field('source_funds'), 'पेंशन और खेती');
    expect(r).toMatchObject({ display: 'SALARY/PENSION, AGRICULTURE', speech: { hi: 'तनख्वाह या पेंशन और खेती', en: 'Salary/Pension and Agriculture' } });
    const options = choiceOptions(field('source_funds'), r);
    expect(options.filter((o) => o.ticked).map((o) => o.label)).toEqual(['SALARY/PENSION', 'AGRICULTURE']);
  });

  it('occupation stays single choice: two of its options heard is a tie, asked again', () => {
    expect(validate(field('occupation'), 'रिटायर हूँ और खेती करता हूँ').ok).toBe(false);
    expect(validate(field('occupation'), 'रिटायर हूँ').value).toBe('retired');
  });
});
