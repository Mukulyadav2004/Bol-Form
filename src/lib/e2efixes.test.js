// Unit tests for the fixes from the owner's end-to-end test (12 Dec): spoken decimals, negation in choices,
// the address-change answer, the state from a PIN, and place names.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { joinSpokenDecimals, parseAmount, parseAmountRange } from './numbers.js';
import { negatedOptions, changeAnswer } from './commands.js';
import { stateOfPin, placeName } from './address.js';
import { validateChoice } from './validators.js';
import { toBlockCapitals } from './translit.js';

describe('spoken decimal point', () => {
  it.each([
    ['एक पॉइंट दो पांच लाख', 125000],
    ['एक दशमलव पांच लाख', 150000],
    ['one point five lakh', 150000],
    ['एक पॉइंट पच्चीस लाख', 125000],
    ['1.25 लाख', 125000],
    ['सवा लाख', 125000],
    ['दो लाख पचास हज़ार', 250000],
  ])('%s = %d', (said, n) => expect(parseAmount(said)).toBe(n));

  it('joins only "<number> point <digits>"', () => {
    expect(joinSpokenDecimals('एक पॉइंट दो पांच लाख')).toEqual(['1.25', 'लाख']);
    expect(joinSpokenDecimals('पॉइंट दो')).toEqual(['पॉइंट', 'दो']);
  });

  it('a range with a decimal: 1 लाख से 1.25 लाख', () => {
    expect(parseAmountRange('1 लाख से 1.25 लाख')).toMatchObject({ min: 100000, max: 125000, range: true });
    expect(parseAmountRange('एक लाख से एक पॉइंट दो पांच लाख')).toMatchObject({ min: 100000, max: 125000 });
  });
});

describe('negation in a choice', () => {
  const DOCS = [
    { id: 'aadhaar', label_hi: 'आधार कार्ड', label_en: 'Aadhaar', keywords: ['आधार'] },
    { id: 'voter', label_hi: 'वोटर कार्ड', label_en: 'Voter ID', keywords: ['वोटर', 'वोटर आईडी'] },
    { id: 'passport', label_hi: 'पासपोर्ट', label_en: 'Passport', keywords: ['passport'] },
  ];
  const pick = (text) => {
    const r = validateChoice(text, DOCS);
    return r.ok ? r.value : r.error.code;
  };

  it.each([
    ['भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है', 'voter'],
    ['आधार कार्ड तो ना है पैन कार्ड भी ना है हाँ वोटर आईडी है', 'voter'], // no commas
    ['आधार कोनी, पासपोर्ट है', 'passport'],
    ['आधार नी है वोटर है', 'voter'],
    ['ना आधार है ना वोटर, पासपोर्ट है', 'passport'],
    ['आधार कार्ड ना है', 'negated_only'],
    ['आधार कार्ड', 'aadhaar'],
  ])('%s -> %s', (said, want) => expect(pick(said)).toBe(want));

  it('an option said once with a negation and once without still counts', () => {
    const { negated } = negatedOptions('आधार नहीं, हाँ आधार है', DOCS);
    expect(negated.has('aadhaar')).toBe(false);
  });
});

describe('"क्या आपका पता या मोबाइल नंबर बदला है?"', () => {
  it.each([
    ['पता बदला है', 'yes'],
    ['घर बदल लिया', 'yes'],
    ['हाँ बदला', 'yes'],
    ['हां जी पता बदल गया', 'yes'],
    ['नहीं बदला', 'no'],
    ['पता और मोबाइल दोनों वही हैं', 'no'],
    ['पता वही है बस नया सिम लिया है', 'mobile'],
    ['मोबाइल बदला है', 'mobile'],
    ['हाँ', null],
    ['पता नहीं', null],
  ])('%s -> %s', (said, want) => expect(changeAnswer(said)).toBe(want));
});

describe('state from the PIN code', () => {
  it.each([
    ['122001', 'HARYANA'],
    ['226001', 'UTTAR PRADESH'],
    ['110001', 'DELHI'],
    ['160017', null], // Punjab or Chandigarh: still asked
    ['248001', null], // UP or Uttarakhand
    ['12200', null],
  ])('%s -> %s', (pin, want) => expect(stateOfPin(pin)?.print ?? null).toBe(want));
});

describe('place names', () => {
  it.each([
    ['मेरा गांव बलेवा है', 'BALEWA'],
    ['मेरा गांव बलेवा है और शहर गुरुग्राम है', 'BALEWA, GURUGRAM'],
    ['गांव बलेवा, जिला गुरुग्राम', 'BALEWA, GURUGRAM'],
    ['हम गुरुग्राम में भर रहे हैं', 'GURUGRAM'],
    ['सीतापुर', 'SITAPUR'],
  ])('%s -> %s', (said, want) => expect(placeName(said)?.value).toBe(want));

  it('BALEWA and GURUGRAM are spelt the usual way', () => {
    expect(toBlockCapitals('बलेवा')).toBe('BALEWA');
    expect(toBlockCapitals('गुरुग्राम')).toBe('GURUGRAM');
  });
});

describe('residence: "मेरा घर है" means owned (owner test, 13 Dec)', () => {
  const rekyc = JSON.parse(readFileSync(new URL('../forms/rekyc.json', import.meta.url), 'utf8'));
  const choices = rekyc.fields.find((f) => f.id === 'residence').choices;
  it.each([
    ['जी मेरा घर है', 'owned'],
    ['घर मेरा है', 'owned'],
    ['मेरा मकान है', 'owned'],
    ['मेरा घर किराए का है', 'rental'],
  ])('%s -> %s', (said, id) => {
    expect(validateChoice(said, choices)).toMatchObject({ ok: true, value: id });
  });
});
