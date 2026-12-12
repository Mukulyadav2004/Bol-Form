import { describe, it, expect } from 'vitest';
import { answerTokens, classifyYesNo, yesNoIntent, readBackIntent, matchChoice, matchCommand } from './commands.js';
import { LANGUAGES } from '../engine/flow.js';
import { FORMS } from '../forms/index.js';

describe('readBackIntent: only clear yes/no words count', () => {
  const cases = [
    ['जी', 'unclear'], ['जी जी', 'unclear'], ['शायद सही है', 'unclear'], ['shayad', 'unclear'], ['अच्छा', 'unclear'],
    ['हम्म', 'unclear'], ['उम्म', 'unclear'], ['पता नहीं', 'unclear'], ['नहीं पता', 'unclear'], ['याद नहीं', 'unclear'],
    ['क्या बोले सुनाई नहीं दिया फिर से बोलो', 'unclear'], ['हाँ नहीं', 'unclear'],
    ['जी हाँ', 'yes'], ['हाँ जी', 'yes'], ['जी सही है', 'yes'], ['ठीक है', 'yes'], ['yes', 'yes'],
    ['जी नहीं', 'no'], ['नहीं', 'no'], ['गलत है', 'no'], ['राकेश कुमार', null],
  ];
  for (const [text, want] of cases) it(`${text} -> ${want}`, () => expect(readBackIntent(text)).toBe(want));
});

describe('classifyYesNo', () => {
  // PROJECT_CONTEXT §7 lexicon
  const yes = ['हाँ', 'हां', 'हा', 'जी', 'जी हाँ', 'सही', 'ठीक है', 'yes', 'haan', 'ha', 'correct'];
  const no = ['नहीं', 'ना', 'गलत', 'no', 'nahi'];
  for (const text of yes) it(`${text} -> yes`, () => expect(classifyYesNo(text)).toBe('yes'));
  for (const text of no) it(`${text} -> no`, () => expect(classifyYesNo(text)).toBe('no'));

  const cases = [
    // negation wins over politeness and over "ok"
    ['जी नहीं', 'no'], ['नहीं जी', 'no'], ['ठीक नहीं है', 'no'], ['सही नहीं', 'no'], ['not correct', 'no'],
    ['हाँ, गलत है', 'no'], ['नहीं ना', 'no'], ['न', 'no'],
    // ना as a tag question
    ['सही है ना', 'yes'], ['हाँ ना', 'yes'], ['हाँ, ये मेरा नाम है ना', 'yes'],
    // contradictions: ask again
    ['गलत नहीं', null], ['not wrong', null], ['हाँ नहीं', null],
    // English in Devanagari, and Hinglish
    ['यस', 'yes'], ['नो', 'no'], ['ओके', 'yes'], ['ji haan', 'yes'], ['हाँ हाँ बिल्कुल सही', 'yes'], ['OK', 'yes'],
    // not a yes/no answer
    ['रमेश कुमार', null], ['पाँच हज़ार', null], ['', null],
  ];
  for (const [text, answer] of cases) it(`${JSON.stringify(text)} -> ${answer}`, () => expect(classifyYesNo(text)).toBe(answer));

  // Bug from the first real Chrome test: "आगे बढ़े और हाँ" did not count as "हाँ, आगे बढ़ें". Intent and keywords
  // in any order, never the exact button phrase.
  const byIntent = [
    ['आगे बढ़े और हाँ', 'yes'], ['हां जी', 'yes'], ['ok चलो', 'yes'],
    ['नहीं मत बढ़ो', 'no'], ['मत बढ़ो', 'no'], ['जी नहीं', 'no'],
    ['हाँ नहीं', null],
    // more of the same
    ['आगे बढ़ें', 'yes'], ['बढ़िए', 'yes'], ['चलिए', 'yes'], ['हाँ, आगे बढ़ो', 'yes'], ['आगे बढ़ो ना', 'yes'],
    ['ठीक है ना', 'yes'], ['theek hai', 'yes'], ['okay', 'yes'], ['haan ji', 'yes'], ['जी', 'yes'], ['सही है जी', 'yes'],
    ['आगे मत बढ़ो', 'no'], ['nahi', 'no'], ['mat karo', 'no'], ['नहीं, गलत है', 'no'], ['wrong', 'no'], ['ना जी ना', 'no'],
    ['ok नहीं', 'no'], ['yes no', null], ['हाँ मत करो', null],
  ];
  for (const [text, answer] of byIntent) it(`${JSON.stringify(text)} -> ${answer}`, () => expect(classifyYesNo(text)).toBe(answer));
});

describe('yesNoIntent', () => {
  it('tells a contradiction apart from an answer with no yes/no words', () => {
    expect(yesNoIntent('हाँ नहीं')).toBe('unclear');
    expect(yesNoIntent('गलत नहीं')).toBe('unclear');
    expect(yesNoIntent('yes no')).toBe('unclear');
    expect(yesNoIntent('रमेश कुमार शर्मा')).toBeNull();
    expect(yesNoIntent('आगे बढ़े और हाँ')).toBe('yes');
    expect(yesNoIntent('नहीं मत बढ़ो')).toBe('no');
  });
});

describe('answerTokens', () => {
  it('removes punctuation and folds spelling variants to one token', () => {
    expect(answerTokens('हां जी, आगे बढ़ें!')).toEqual(['हाँ', 'जी', 'आगे', 'बढ़']);
    expect(answerTokens('हाँ हा haan ha')).toEqual(['हाँ', 'हाँ', 'हाँ', 'हाँ']);
    expect(answerTokens('बढ़े बढ़ें बढ़ो बढ़िए')).toEqual(['बढ़', 'बढ़', 'बढ़', 'बढ़']);
    expect(answerTokens('OK okay ओके  theek  nahi नही')).toEqual(['ok', 'ok', 'ok', 'ठीक', 'नहीं', 'नहीं']);
  });
});

// The form choice, from the real form files.
// The withdrawal slip and the FD form in that order, so the ordinals below stay about them.
const FORM_OPTIONS = FORMS.filter((f) => f.id !== 'rekyc').map((form) => ({ id: form.id, ...form.choice }));
const GENDER = [
  { id: 'male', label_hi: 'पुरुष', label_en: 'Male', keywords: ['आदमी', 'मर्द', 'मेल'] },
  { id: 'female', label_hi: 'महिला', label_en: 'Female', keywords: ['औरत', 'स्त्री', 'फीमेल'] },
  { id: 'other', label_hi: 'अन्य', label_en: 'Other', keywords: ['other'] },
];

describe('matchChoice: Re-KYC patterns', () => {
  const ALL = FORMS.map((form) => ({ id: form.id, ...form.choice }));
  const pick = (text) => matchChoice(text, ALL)?.id ?? null;

  it.each([
    'री केवाईसी', 'रे केवाईसी', 'प्री केवाईसी', 'री के वाई सी', 'रीकेवाईसी', 'केवाईसी', 'के वाई सी', 're kyc', 'rekyc', 'KYC',
    // spellings no keyword lists: the pattern catches them
    'केवाइसी', 'कैवाईसी', 'K.Y.C.', 're-KYC करवाना है', 'मुझे kyc update', 'पैसे निकालने वाला नहीं, केवायसी',
  ])('%s -> rekyc', (said) => expect(pick(said)).toBe('rekyc'));

  it.each([
    ['गाँव के वासी हैं', null],
    ['पैसे निकालने हैं', 'withdrawal'],
    ['bank you can', null],
  ])('%s does not pick rekyc', (said, id) => expect(pick(said)).toBe(id));
});

describe('matchChoice', () => {
  const pick = (text, options = FORM_OPTIONS) => matchChoice(text, options)?.id ?? null;

  // The bug report's cases: keywords in any order, and ordinals.
  it.each([
    ['पहला वाला', 'withdrawal'],
    ['fd करना है', 'fd'],
    ['पैसे निकालने हैं', 'withdrawal'],
  ])('%s -> %s', (said, id) => expect(pick(said)).toBe(id));

  it.each([
    // keywords anywhere, in any spelling Chrome writes
    ['निकालने हैं पैसे', 'withdrawal'], ['विड्रॉल', 'withdrawal'], ['कैश निकालना है', 'withdrawal'], ['withdrawal slip', 'withdrawal'],
    ['FD', 'fd'], ['एफ डी', 'fd'], ['f.d.', 'fd'], ['एफ़डी', 'fd'], ['पैसे जमा करने हैं', 'fd'], ['fixed deposit खोलना है', 'fd'],
    // ordinals
    ['दूसरा वाला', 'fd'], ['पहले वाला', 'withdrawal'], ['first', 'withdrawal'], ['2', 'fd'], ['दो', 'fd'], ['एक नंबर', 'withdrawal'],
    // a keyword always beats an ordinal: दो here is "give"
    ['निकासी पर्ची भर दो', 'withdrawal'], ['एक fd बनानी है', 'fd'],
    // "भर दो" alone does not turn "दो" into option 2
    ['पर्ची भर दो', null],
    // more keyword hits win
    ['निकासी नहीं, fixed deposit', 'fd'],
    // a tie, or nothing: ask again
    ['निकासी या एफडी', null], ['एक दो', null], ['हम्म', null], ['', null],
  ])('%s -> %s', (said, id) => expect(pick(said)).toBe(id));

  it('labels and keywords match whole words only', () => {
    expect(pick('Female', GENDER)).toBe('female'); // "male" is not inside "female"
    expect(pick('जी मैं औरत हूँ', GENDER)).toBe('female');
    expect(pick('पुरुष या महिला', GENDER)).toBeNull();
    expect(pick('पता नहीं', GENDER)).toBeNull();
  });

  it('works for the language question too', () => {
    expect(pick('हिंदी में बोलिए', LANGUAGES)).toBe('hi');
    expect(pick('English please', LANGUAGES)).toBe('en');
    expect(pick('अंग्रेजी', LANGUAGES)).toBe('en');
    expect(pick('दूसरा', LANGUAGES)).toBe('en');
  });
});

const FIELDS = [
  { id: 'name', label_hi: 'नाम', label_en: 'Name', aliases: ['पूरा नाम'] },
  { id: 'account', label_hi: 'खाता संख्या', label_en: 'Account number', aliases: ['खाता', 'खाता नंबर', 'अकाउंट', 'account'] },
  { id: 'amount', label_hi: 'रकम', label_en: 'Amount', aliases: ['राशि', 'पैसे'] },
  { id: 'mobile', label_hi: 'मोबाइल नंबर', label_en: 'Mobile number', aliases: ['मोबाइल', 'फ़ोन', 'फ़ोन नंबर', 'mobile', 'phone'] },
];

describe('matchCommand', () => {
  const cases = [
    // day-1 test items C1–C6 and §6
    ['वापस', 'back'], ['दोबारा', 'repeat'], ['छोड़ो', 'skip'], ['मदद', 'help'], ['रुको', 'pause'],
    // polite words and verbs around the command
    ['पीछे जाओ', 'back'], ['go back', 'back'], ['फिर से बोलिए', 'repeat'], ['please repeat', 'repeat'], ['क्या', 'repeat'],
    ['छोड़ दो', 'skip'], ['छोड़ दीजिए', 'skip'], ['समझ नहीं आया', 'explain'], ['help', 'help'], ['मदद चाहिए', 'help'], ['दोहराओ', 'repeat'], ['फिर से बोलो', 'repeat'], ['पीछे', 'back'], ['रुक जाओ', 'pause'],
    ['stop', 'pause'], ['एक मिनट', 'pause'], ['स्टॉप', 'pause'],
    ['क्या बोला', 'repeat'], ['क्या कहा आपने', 'repeat'], ['what did you say', 'repeat'],
  ];
  for (const [text, type] of cases) it(`${text} -> ${type}`, () => expect(matchCommand(text)).toEqual({ type }));

  it('"<field> बदलो" names the field', () => {
    expect(matchCommand('मोबाइल नंबर बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'mobile' });
    expect(matchCommand('नाम बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'name' });
    expect(matchCommand('change mobile number', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'mobile' });
    expect(matchCommand('मेरा फ़ोन नंबर बदलिए', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'mobile' });
    expect(matchCommand('रकम बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'amount' });
    expect(matchCommand('मोबाइल वाला नंबर बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: 'mobile' });
  });

  it('a change without a recognisable field still says "change"', () => {
    expect(matchCommand('बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: null });
    expect(matchCommand('पता बदलो', { fields: FIELDS })).toEqual({ type: 'change', fieldId: null });
  });

  it('answers are not commands', () => {
    for (const text of ['दो', 'रमेश कुमार', 'दोबारा पाँच हज़ार', 'वापस जाना है मुझे घर', 'हाँ', 'नहीं', '', 'पाँच हज़ार']) {
      expect(matchCommand(text, { fields: FIELDS }), text).toBeNull();
    }
  });

  it('long answers are never commands', () => {
    expect(matchCommand('मकान नंबर बारह गली नंबर तीन शिवाजी नगर लखनऊ बदलो', { fields: FIELDS })).toBeNull();
  });
});
