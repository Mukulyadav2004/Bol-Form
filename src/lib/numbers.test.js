import { describe, it, expect } from 'vitest';
import {
  HINDI_NUMBER_WORDS, numberWordValue, parseAmount, parseDigitString,
  numberToWordsEN, amountToWordsEN, numberToWordsHI, amountToSpeech, digitsToSpeech, yearToWordsHI,
} from './numbers.js';

describe('number word tables', () => {
  it('has a Hindi word for every number 0–99', () => {
    expect(HINDI_NUMBER_WORDS).toHaveLength(100);
    HINDI_NUMBER_WORDS.forEach((word, value) => expect(numberWordValue(word), word).toBe(value));
  });

  const cases = [
    // Hindi spelling variants (PROJECT_CONTEXT §7 names पचास/पच्चास and अट्ठावन/अठावन)
    ['पच्चास', 50], ['अठावन', 58], ['पांच', 5], ['छः', 6], ['पन्द्रह', 15], ['चौव्वन', 54], ['उनासी', 79],
    ['सतासी', 87], ['चौवालीस', 44], ['सरसठ', 67],
    // English
    ['zero', 0], ['oh', 0], ['five', 5], ['Nineteen', 19], ['ninety', 90], ['fifteenth', 15], ['fourty', 40],
    // English in Devanagari
    ['ज़ीरो', 0], ['जीरो', 0], ['फाइव', 5], ['नाइन', 9], ['ट्वेंटी', 20], ['फिफ्टी', 50], ['सेवेंटी', 70],
    // Hindi in Latin script
    ['paanch', 5], ['panch', 5], ['teen', 3], ['das', 10], ['pachas', 50], ['nabbe', 90],
  ];
  for (const [word, value] of cases) it(`${word} = ${value}`, () => expect(numberWordValue(word)).toBe(value));

  it('returns undefined for non-number words', () => {
    for (const word of ['रमेश', 'हज़ार', 'नहीं', 'mobile', '']) expect(numberWordValue(word)).toBeUndefined();
  });
});

describe('parseAmount', () => {
  const cases = [
    // PROJECT_CONTEXT §7 examples
    ['पाँच हज़ार', 5000], ['एक लाख पचास हज़ार', 150000], ['उन्नीस सौ अट्ठावन', 1958],
    // day-1 test items A1–A6
    ['बारह हज़ार पाँच सौ', 12500], ['डेढ़ लाख', 150000], ['साढ़े तीन हज़ार रुपये', 3500], ['five thousand rupees', 5000],
    // fractions
    ['ढाई हज़ार', 2500], ['डेढ़ सौ', 150], ['सवा लाख', 125000], ['सवा दो लाख', 225000], ['पौने दो लाख', 175000],
    ['साढ़े बारह सौ', 1250], ['one and a half lakh', 150000], ['ढाई', 2.5],
    // digits as Chrome may return them
    ['5000', 5000], ['₹5,000', 5000], ['1,50,000 रुपए', 150000], ['1.5 लाख', 150000], ['5 हज़ार', 5000],
    ['5000रुपये मात्र', 5000], ['१२५००', 12500], ['19 सौ 58', 1958],
    // spelling variants and scripts
    ['पांच हजार', 5000], ['दस करोड़', 100000000], ['एक करोड़ बीस लाख', 12000000],
    ['twenty five thousand five hundred', 25500], ['one lakh twenty five thousand', 125000],
    ['फाइव थाउजेंड', 5000], ['paanch hazaar', 5000], ['ek lakh', 100000],
    // odd but valid
    ['हज़ार', 1000], ['सौ', 100], ['पाँच सौ हज़ार', 500000], ['एक हज़ार एक', 1001], ['दो', 2],
    // fillers around the number
    ['जी मेरे को पाँच हज़ार रुपये चाहिए', 5000], ['amount is five thousand only', 5000],
  ];
  for (const [text, value] of cases) it(`${text} -> ${value}`, () => expect(parseAmount(text)).toBe(value));

  it('returns null when there is no number', () => {
    for (const text of ['', 'पता नहीं', 'रुपये', 'साढ़े', 'hello']) expect(parseAmount(text), text).toBeNull();
  });
});

describe('parseDigitString', () => {
  const cases = [
    // day-1 test items M1–M4, P1, H1
    ['नौ आठ सात छह पाँच चार तीन दो एक शून्य', '9876543210'],
    ['अट्ठानवे छिहत्तर चौवन बत्तीस दस', '9876543210'],
    ['नौ आठ डबल सात छह पाँच चार तीन दो एक', '9877654321'],
    ['nine eight seven six five four three two one zero', '9876543210'],
    ['दो दो छह शून्य शून्य एक', '226001'],
    ['मेरा mobile number है nine eight seven six five four three two one zero', '9876543210'],
    // digits as Chrome may return them
    ['9876543210', '9876543210'], ['98765 43210', '9876543210'], ['98765-43210', '9876543210'],
    ['९८७६५४३२१०', '9876543210'], ['+91 98765 43210', '919876543210'], ['226 001', '226001'],
    // mixed digits and words (PROJECT_CONTEXT §7)
    ['98 76 5 डबल 4 3210', '98765443210'],
    ['double nine eight triple zero', '998000'],
    ['nine oh two', '902'],
    ['नौ सौ अस्सी सात छह', '98076'],
    ['फाइव टू नाइन', '529'],
    ['ज़ीरो', '0'],
    // fillers
    ['जी मेरा नंबर है नौ आठ सात', '987'],
  ];
  for (const [text, digits] of cases) it(`${text} -> ${digits}`, () => expect(parseDigitString(text)).toBe(digits));

  it('returns null when there are no digits', () => {
    for (const text of ['', 'मेरा नंबर', 'double', 'pata nahi']) expect(parseDigitString(text), text).toBeNull();
  });
});

describe('amountToWordsEN (printed slip)', () => {
  const cases = [
    [12500, 'RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY'], // PROJECT_CONTEXT §7
    [5000, 'RUPEES FIVE THOUSAND ONLY'],
    [150000, 'RUPEES ONE LAKH FIFTY THOUSAND ONLY'],
    [9999999, 'RUPEES NINETY NINE LAKH NINETY NINE THOUSAND NINE HUNDRED NINETY NINE ONLY'],
    [12345678, 'RUPEES ONE CRORE TWENTY THREE LAKH FORTY FIVE THOUSAND SIX HUNDRED SEVENTY EIGHT ONLY'],
    [1001, 'RUPEES ONE THOUSAND ONE ONLY'], [100, 'RUPEES ONE HUNDRED ONLY'], [1, 'RUPEES ONE ONLY'],
    [0, 'RUPEES ZERO ONLY'],
  ];
  for (const [n, words] of cases) it(`${n}`, () => expect(amountToWordsEN(n)).toBe(words));

  it('rejects fractions and negatives', () => {
    expect(() => amountToWordsEN(1.5)).toThrow(RangeError);
    expect(() => amountToWordsEN(-1)).toThrow(RangeError);
  });
});

describe('Hindi words for read-back', () => {
  it('numberToWordsHI', () => {
    expect(numberToWordsHI(150000)).toBe('एक लाख पचास हज़ार');
    expect(numberToWordsHI(12500)).toBe('बारह हज़ार पाँच सौ');
    expect(numberToWordsHI(20000000)).toBe('दो करोड़');
    expect(numberToWordsHI(0)).toBe('शून्य');
  });
  it('amountToSpeech', () => {
    expect(amountToSpeech(5000)).toBe('पाँच हज़ार रुपये');
    expect(amountToSpeech(1)).toBe('एक रुपया');
    expect(amountToSpeech(5000, 'en')).toBe('five thousand rupees');
  });
  it('digitsToSpeech', () => {
    expect(digitsToSpeech('9876543210')).toBe('नौ, आठ, सात, छह, पाँच, चार, तीन, दो, एक, शून्य');
    expect(digitsToSpeech('226001', 'en')).toBe('two, two, six, zero, zero, one');
  });
  it('yearToWordsHI', () => {
    expect(yearToWordsHI(1958)).toBe('उन्नीस सौ अट्ठावन');
    expect(yearToWordsHI(1900)).toBe('उन्नीस सौ');
    expect(yearToWordsHI(2025)).toBe('दो हज़ार पच्चीस');
  });
});

describe('round trip: words we speak are words we can parse', () => {
  const sample = [0, 1, 9, 10, 19, 58, 99, 100, 101, 999, 1000, 1958, 12500, 99999, 100000, 150000, 1234567, 9999999];
  for (let n = 0; n <= 3000; n += 37) sample.push(n);
  it('Hindi', () => sample.forEach((n) => expect(parseAmount(numberToWordsHI(n)), String(n)).toBe(n)));
  it('English', () => sample.forEach((n) => expect(parseAmount(numberToWordsEN(n)), String(n)).toBe(n)));
  it('Hindi years', () => [1930, 1958, 1999, 2001].forEach((y) => expect(parseAmount(yearToWordsHI(y))).toBe(y)));
  it('digits', () => expect(parseDigitString(digitsToSpeech('9876543210'))).toBe('9876543210'));
});
