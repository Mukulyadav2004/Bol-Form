import { describe, it, expect } from 'vitest';
import { validate, validateBand, validatePan, validateYesNo, validateAccount, explainError } from './validators.js';
import { initialState, reduce } from '../engine/flow.js';
import { FORMS } from '../forms/index.js';
import rekyc from '../forms/rekyc.json';
import { choiceOptions, printPages } from '../print/layout.js';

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

describe('validateBand: a range of income ("डेढ़ से दो लाख")', () => {
  const INCOME = rekyc.fields.find((f) => f.id === 'income').bands; // all eight bands of the real form
  it.each([
    ['डेढ़ से दो लाख', '1_3l'], ['दो-तीन लाख', '1_3l'], ['तीन से चार लाख', '3_5l'], ['साठ या सत्तर हज़ार सालाना', '50k_1l'], ['1 से 3 लाख', '1_3l'], ['1 से 2 लाख', '1_3l'],
    ['one to two lakh', '1_3l'], ['do se teen lakh', '1_3l'], ['लगभग डेढ़ से दो लाख', '1_3l'], ['चार-पाँच लाख', '3_5l'],
  ])('%s -> %s (one band)', (said, id) => expect(validateBand(said, INCOME)).toMatchObject({ ok: true, value: id }));

  it('reads back the person\'s own words and the band', () => {
    expect(validateBand('जी करीब डेढ़ से दो लाख', INCOME)).toMatchObject({
      value: '1_3l', display: '1-3 LAC', speech: { hi: 'डेढ़ से दो लाख, यानी एक से तीन लाख', en: 'डेढ़ से दो लाख, that is 1-3 Lac' },
    });
    expect(validateBand('दो-तीन लाख', INCOME).speech.hi).toBe('दो-तीन लाख, यानी एक से तीन लाख');
  });

  it('a band\'s own label said aloud is that band, read back once', () => {
    expect(validateBand('एक से तीन लाख', INCOME)).toMatchObject({ value: '1_3l', speech: { hi: 'एक से तीन लाख' } });
    expect(validateBand('1 से 3 लाख', INCOME)).toMatchObject({ value: '1_3l', speech: { hi: 'एक से तीन लाख' } });
    expect(validateBand('पचास हज़ार से एक लाख', INCOME)).toMatchObject({ value: '50k_1l' });
  });

  it('across bands: asks which is closer, naming only those bands', () => {
    const result = validateBand('अस्सी हज़ार से सवा लाख', INCOME);
    expect(result).toMatchObject({ ok: false, error: { code: 'band_span' } });
    expect(explainError(result.error, 'hi')).toBe('इनमें से किसके ज़्यादा पास है: पचास हज़ार से एक लाख या एक से तीन लाख?');
    expect(explainError(result.error, 'en')).toBe('Which is closer: 50,000-1 Lac or 1-3 Lac?');
    expect(validateBand('2 to 4 lakh', INCOME)).toMatchObject({ ok: false, error: { code: 'band_span' } });
  });

  it('true compounds and sums are unchanged', () => {
    expect(validateBand('दो लाख पचास हज़ार', INCOME)).toMatchObject({ value: '1_3l', speech: { hi: 'एक से तीन लाख' } });
    expect(validateBand('पेंशन से साठ हज़ार, खेती से बीस हज़ार साल का', INCOME)).toMatchObject({ value: '50k_1l' });
    expect(validateBand('पेंशन से एक लाख, खेती से एक लाख', INCOME)).toMatchObject({ value: '1_3l' });
    expect(validateBand('एक लाख से कम', INCOME)).toMatchObject({ value: '50k_1l' });
  });
});

describe('validateBand: corrections, periods and the follow-up questions', () => {
  const INCOME = rekyc.fields.find((f) => f.id === 'income').bands;
  const ask = (said, clarify) => validateBand(said, INCOME, clarify ? { clarify } : undefined);

  it.each([
    ['तीन लाख नहीं, चार लाख', '3_5l'], ['नहीं नहीं, चार लाख', '3_5l'], ['दो लाख, सॉरी, तीन लाख', '1_3l'],
    ['पचास हज़ार सालाना, मतलब साठ', '50k_1l'], ['दो नहीं, तीन से चार लाख', '3_5l'], ['एक लाख, हाँ एक लाख', '50k_1l'],
  ])('a correction keeps the corrected value: %s -> %s', (said, id) => expect(ask(said)).toMatchObject({ ok: true, value: id }));

  it('"X नहीं" alone asks again, never adds anything up', () => {
    expect(ask('तीन लाख नहीं')).toMatchObject({ ok: false, error: { code: 'negated_only' } });
    expect(explainError({ code: 'negated_only' })).toBe('तो सही जवाब बताइए।');
  });

  it.each([
    ['महीने का दस हज़ार', '1_3l', 'महीने का दस हज़ार, यानी साल का एक लाख बीस हज़ार, एक से तीन लाख'],
    ['पेंशन बारह हज़ार', '1_3l', 'पेंशन बारह हज़ार, यानी साल का एक लाख चवालीस हज़ार, एक से तीन लाख'],
    ['monthly 20000', '1_3l', 'monthly 20000, यानी साल का दो लाख चालीस हज़ार, एक से तीन लाख'],
    ['हफ्ते के दो हज़ार', '1_3l', 'हफ्ते के दो हज़ार, यानी साल का एक लाख चार हज़ार, एक से तीन लाख'],
    ['रोज़ के तीन सौ, महीने में बीस दिन', '50k_1l', 'रोज़ के तीन सौ, महीने में बीस दिन, यानी साल का बहत्तर हज़ार, पचास हज़ार से एक लाख'],
    ['महीने का सात-आठ हज़ार', '50k_1l', 'महीने का सात-आठ हज़ार, यानी साल का चौरासी हज़ार से छियानवे हज़ार, पचास हज़ार से एक लाख'],
  ])('a period makes it yearly: %s', (said, id, hi) => expect(ask(said)).toMatchObject({ ok: true, value: id, speech: { hi } }));

  it('pension with other sources says nothing about the period', () => {
    expect(ask('पेंशन साठ हज़ार और ब्याज बीस हज़ार')).toMatchObject({ ok: false, error: { code: 'band_period' } });
    expect(ask('पेंशन एक लाख, ब्याज बीस हज़ार')).toMatchObject({ ok: true, value: '1_3l' });
  });

  it('no period and under one lakh: "महीने का या साल का?", and the answer completes it', () => {
    const first = ask('दस हज़ार');
    expect(first).toMatchObject({ ok: false, error: { code: 'band_period', clarify: { kind: 'period', min: 10000 } } });
    expect(explainError(first.error)).toBe('महीने का या साल का?');
    expect(ask('महीने का', first.error.clarify)).toMatchObject({ value: '1_3l', speech: { hi: 'दस हज़ार, महीने का, यानी साल का एक लाख बीस हज़ार, एक से तीन लाख' } });
    expect(ask('साल का', first.error.clarify)).toMatchObject({ value: 'lt50k', speech: { hi: 'दस हज़ार, साल का, यानी साल का दस हज़ार, पचास हज़ार से कम' } });
    expect(ask('पता नहीं', first.error.clarify)).toMatchObject({ ok: false, error: { code: 'band_period' } });
    expect(ask('दो लाख', first.error.clarify)).toMatchObject({ ok: true, value: '1_3l' }); // a new amount starts over
    expect(ask('एक लाख')).toMatchObject({ ok: true, value: '50k_1l' }); // one lakh and up: yearly
    expect(ask('कुछ नहीं')).toMatchObject({ ok: true, value: 'lt50k' });
  });

  it('per day: asks the days a month, then days x 12 x the daily amount', () => {
    const first = ask('दिहाड़ी चार सौ');
    expect(first).toMatchObject({ ok: false, error: { code: 'band_days', clarify: { kind: 'days', min: 400 } } });
    expect(explainError(first.error)).toBe('महीने में लगभग कितने दिन काम मिलता है?');
    expect(ask('बीस दिन', first.error.clarify)).toMatchObject({ value: '50k_1l', amount: 96000 });
    expect(ask('रोज़ मिलता है', first.error.clarify)).toMatchObject({ value: '1_3l', amount: 144000 });
    expect(ask('पता नहीं', first.error.clarify)).toMatchObject({ ok: false, error: { code: 'band_days' } });
  });
});

describe('validateBand: a spoken amount goes in its income band', () => {
  it.each([
    ['चालीस हज़ार सालाना', 'lt50k'],
    ['पचास हज़ार साल का', '50k_1l'],
    ['साल में पचास हज़ार से कम', 'lt50k'],
    ['एक लाख', '50k_1l'],
    ['एक लाख से ज़्यादा', '1_3l'],
    ['डेढ़ लाख', '1_3l'],
    ['साल में करीब दो लाख रुपये', '1_3l'],
    ['बीस लाख', 'gt15l'],
    ['कुछ नहीं', 'lt50k'],
    ['option:1_3l', '1_3l'],
  ])('%s -> %s', (said, id) => expect(validateBand(said, BANDS)).toMatchObject({ ok: true, value: id }));

  it('reads the band back by its Hindi name and prints its English label', () => {
    expect(validateBand('दो लाख', BANDS)).toMatchObject({ display: '1-3 LAC', speech: { hi: 'एक से तीन लाख', en: '1-3 Lac' } });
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

describe('"पता या मोबाइल बदला?": only the mobile (owner decision, 8 Dec)', () => {
  const changed = FORMS.find((f) => f.id === 'rekyc').fields.find((f) => f.id === 'changed');
  it.each([
    ['मोबाइल बदला है, पता वही', 'mobile'],
    ['पता नहीं बदला पर मोबाइल नया है', 'mobile'],
    ['पता वही, नंबर नया', 'mobile'],
    ['नया नंबर है', 'mobile'],
    ['नंबर बदल गया', 'mobile'],
    ['नहीं, पर नंबर नया है', 'mobile'],
    ['हाँ, पता बदला और मोबाइल भी', 'yes'],
    ['हाँ, मोबाइल 9876543210 है', 'yes'],
    ['मोबाइल नहीं बदला, पता भी वही', 'no'],
    ['नहीं', 'no'],
  ])('%s -> %s', (said, value) => {
    expect(validate(changed, said)).toMatchObject({ ok: true, value });
  });

  it.each(['पता बदला और मोबाइल भी', 'घर बदल लिया है', 'मकान नंबर बदला है'])('the address changed too: never "mobile" (%s)', (said) => {
    expect(validate(changed, said).value).not.toBe('mobile');
  });

  it('ticks "I wish to change", asks only the new mobile number, then skips the address', () => {
    let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: 0, canListen: true });
    const say = (text) => (state = reduce(state, { type: 'ANSWER', alternatives: [text], via: 'voice' }));
    for (const a of ['हिंदी', 'हाँ', 'री केवाईसी']) say(a);
    const form = FORMS.find((f) => f.id === 'rekyc');
    const before = form.fields.slice(0, form.fields.findIndex((f) => f.id === 'changed'));
    const values = Object.fromEntries(before.map((f) => [f.id, { value: 'x', display: 'X' }]));
    state = { ...state, fieldId: 'changed', step: 'ask', values };
    say('मोबाइल बदला है, पता वही');
    expect(state.values.changed).toMatchObject({ value: 'mobile', display: 'MOBILE ONLY' });
    expect(state.fieldId).toBe('mobile');
    say('9876543210');
    say('हाँ');
    expect(state.values.mobile.value).toBe('9876543210');
    expect(state.fieldId).toBe('place'); // no address questions
    const { pages } = printPages(form, { ...state.values, changed: state.values.changed }, 0);
    const ticks = pages[0].rows.flat().filter((c) => c.style === 'choice').flatMap((c) => c.options);
    expect(ticks.find((o) => o.label.startsWith('I WISH TO CHANGE') || o.label.startsWith('I wish to change'))).toMatchObject({ ticked: true });
    expect(ticks.find((o) => /^there is no change/i.test(o.label))).toMatchObject({ ticked: false });
  });
});

describe('the date of birth read-back always says the full year', () => {
  const dob = FORMS.find((f) => f.id === 'rekyc').fields.find((f) => f.id === 'dob');
  it.each([
    ['अगस्त दस सैंतालीस', 'दस अगस्त उन्नीस सौ सैंतालीस', '10 August 1947'],
    ['15-3-58', 'पंद्रह मार्च उन्नीस सौ अट्ठावन', '15 March 1958'],
    ['10 अगस्त 47', 'दस अगस्त उन्नीस सौ सैंतालीस', '10 August 1947'],
  ])('%s -> %s', (said, hi, en) => {
    const result = validate(dob, said, { today: new Date('2026-12-08') });
    expect(result.speech).toEqual({ hi, en });
    expect(result.speech.hi).toMatch(/उन्नीस सौ/);
  });
});

describe('Re-KYC choice words: the ways people name each option', () => {
  const rekyc = FORMS.find((f) => f.id === 'rekyc');
  const field = (id) => rekyc.fields.find((f) => f.id === id);
  const cases = {
    source_funds: [
      ['एग्रीकल्चर', ['agriculture']], ['फार्मिंग', ['agriculture']], ['खेती-बाड़ी', ['agriculture']], ['किसानी', ['agriculture']],
      ['किराये से', ['investment']], ['किराया आता है', ['investment']], ['रेंट', ['investment']], ['इंटरेस्ट', ['investment']],
      ['इन्वेस्टमेंट', ['investment']], ['पेंशन एंड फार्मिंग', ['salary_pension', 'agriculture']], ['पेंशन आवत आय और खेत भी आय', ['salary_pension', 'agriculture']],
    ],
    occupation: [['घर पर रहती हूँ', 'housewife'], ['गृहिणी हूँ', 'housewife'], ['रिटायर हो गया', 'retired']],
    residence: [['भाड़े पर रहते हैं', 'rental'], ['पैतृक संपत्ति है', 'ancestral'], ['बाप-दादा का घर है', 'ancestral'], ['सरकारी मकान', 'company'], ['खुद रो घर है सा', 'owned']],
  };
  for (const [id, list] of Object.entries(cases)) {
    for (const [text, want] of list) it(`${id}: ${text}`, () => expect(validate(field(id), text).value).toEqual(want));
  }
});
