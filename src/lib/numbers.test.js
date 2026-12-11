import { describe, it, expect } from 'vitest';
import {
  HINDI_NUMBER_WORDS, numberWordValue, parseAmount, parseAmountRange, parseDigitString,
  numberToWordsEN, amountToWordsEN, numberToWordsHI, amountToSpeech, digitsToSpeech, yearToWordsHI, numberWordsToDigits, isNumberWord,
  parseDate, parseDay, parseMonth, parseYear, formatDate, dateToSpeech, todayParts, ageOn,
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

describe('parseAmountRange', () => {
  const range = (min, max, spoken) => ({ min, max, range: true, spoken });
  it.each([
    ['डेढ़ से दो लाख', range(150000, 200000, 'डेढ़ से दो लाख')],
    ['दो-तीन लाख', range(200000, 300000, 'दो-तीन लाख')],
    ['पाँच-छह हज़ार', range(5000, 6000, 'पाँच-छह हज़ार')],
    ['दस बारह हज़ार', range(10000, 12000, 'दस-बारह हज़ार')],
    ['पचास हज़ार से एक लाख', range(50000, 100000, 'पचास हज़ार से एक लाख')],
    ['one to two lakh', range(100000, 200000, 'one to two lakh')],
    ['do se teen lakh', range(200000, 300000, 'do se teen lakh')],
    ['एक या डेढ़ लाख', range(100000, 150000, 'एक या डेढ़ लाख')],
    ['दो और तीन लाख के बीच', range(200000, 300000, 'दो और तीन लाख')],
    ['दो लाख से ढाई', range(200000, 250000, 'दो लाख से ढाई')],
    ['80000 to 1.2 lakh', range(80000, 120000, '80000 to 1.2 lakh')],
    ['साढ़े सात से दस लाख', range(750000, 1000000, 'साढ़े सात से दस लाख')],
    ['हमारी कमाई होगी करीब डेढ़ से दो लाख', range(150000, 200000, 'डेढ़ से दो लाख')],
  ])('%s is a range', (text, expected) => expect(parseAmountRange(text)).toEqual(expected));

  it.each([
    ['दो लाख पचास हज़ार', 250000], ['एक लाख पचास हज़ार', 150000], ['twenty five thousand', 25000],
    ['लगभग दो लाख', 200000], ['तकरीबन साठ हज़ार', 60000], ['करीब एक लाख', 100000],
    ['एक लाख से कम', 100000], ['खेती से एक लाख, पेंशन से एक लाख', 200000], ['पेंशन साठ हज़ार और ब्याज बीस हज़ार', 80000],
  ])('%s is one amount (%d)', (text, value) => expect(parseAmountRange(text)).toEqual({ min: value, max: value, range: false, spoken: null }));

  it('null without a number', () => expect(parseAmountRange('पता नहीं')).toBeNull());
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
    expect(digitsToSpeech('9876543210')).toBe('नौ आठ सात छह पाँच। चार तीन दो एक शून्य');
    expect(digitsToSpeech('226001', 'en')).toBe('two two six. zero zero one');
    expect(digitsToSpeech('12345678')).toBe('एक दो तीन चार। पाँच छह सात आठ');
    expect(digitsToSpeech('105')).toBe('एक शून्य पाँच');
    expect(digitsToSpeech('')).toBe('');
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

describe('parseDate', () => {
  const today = new Date(2026, 10, 29); // 29 Nov 2026
  const d = (day, month, year) => ({ day, month, year });
  const cases = [
    // day-1 test items D1–D3 and PROJECT_CONTEXT §6
    ['पंद्रह मार्च उन्नीस सौ अट्ठावन', d(15, 3, 1958)],
    ['fifteen March nineteen fifty-eight', d(15, 3, 1958)],
    ['दो अगस्त साठ', d(2, 8, 1960)],
    ['15 मार्च 1958', d(15, 3, 1958)],
    // fillers and Hindi habits
    ['पाँच जनवरी सन उन्नीस सौ पचास', d(5, 1, 1950)],
    ['पहली तारीख जुलाई उन्नीस सौ पैंसठ', d(1, 7, 1965)],
    ['मेरी जन्म तारीख पंद्रह मार्च उन्नीस सौ अट्ठावन है', d(15, 3, 1958)],
    ['बीस सितम्बर उन्नीस अड़सठ', d(20, 9, 1968)],
    ['२ अक्टूबर १९६९', d(2, 10, 1969)],
    // English orders
    ['March 15 1958', d(15, 3, 1958)],
    ['March fifteenth nineteen fifty eight', d(15, 3, 1958)],
    ['twenty first June nineteen sixty', d(21, 6, 1960)],
    ['June twenty first 1960', d(21, 6, 1960)],
    ['5th Jan 1950', d(5, 1, 1950)],
    ['10 December nineteen oh five', d(10, 12, 1905)],
    ['1 January two thousand five', d(1, 1, 2005)],
    // digits only
    ['15/03/1958', d(15, 3, 1958)], ['15-3-58', d(15, 3, 1958)], ['15.03.1958', d(15, 3, 1958)],
    ['15031958', d(15, 3, 1958)], ['01/01/10', d(1, 1, 2010)],
  ];
  for (const [text, date] of cases) it(`${text}`, () => expect(parseDate(text, { today })).toEqual(date));

  it('returns null for impossible or incomplete dates', () => {
    for (const text of ['31 फरवरी 1958', 'मार्च', 'पंद्रह तीन उन्नीस सौ अट्ठावन', '15 मार्च', 'कल', '', '32/01/1958']) {
      expect(parseDate(text, { today }), text).toBeNull();
    }
  });

  it('accepts 29 Feb only in leap years', () => {
    expect(parseDate('29 फरवरी 1960', { today })).toEqual(d(29, 2, 1960));
    expect(parseDate('29 फरवरी 1961', { today })).toBeNull();
  });
});

describe('date parts (separate-questions fallback)', () => {
  const today = new Date(2026, 10, 29);
  it('parseDay', () => {
    expect(parseDay('पंद्रह')).toBe(15);
    expect(parseDay('twenty first')).toBe(21);
    expect(parseDay('पहली तारीख')).toBe(1);
    expect(parseDay('बत्तीस')).toBeNull();
  });
  it('parseMonth', () => {
    expect(parseMonth('मार्च')).toBe(3);
    expect(parseMonth('सितम्बर का महीना')).toBe(9);
    expect(parseMonth('तीन')).toBe(3);
    expect(parseMonth('तेरह')).toBeNull();
  });
  it('parseYear', () => {
    expect(parseYear('उन्नीस सौ अट्ठावन', { today })).toBe(1958);
    expect(parseYear('nineteen fifty eight', { today })).toBe(1958);
    expect(parseYear('साठ', { today })).toBe(1960);
    expect(parseYear('दस', { today })).toBe(2010);
    expect(parseYear('1958', { today })).toBe(1958);
  });
});

describe('date output and age', () => {
  const date = { day: 15, month: 3, year: 1958 };
  it('formatDate', () => expect(formatDate(date)).toBe('15/03/1958'));
  it('dateToSpeech', () => {
    expect(dateToSpeech(date)).toBe('पंद्रह मार्च उन्नीस सौ अट्ठावन');
    expect(dateToSpeech(date, 'en')).toBe('15 March 1958');
  });
  it('speech round-trips through parseDate', () => {
    expect(parseDate(dateToSpeech(date), { today: new Date(2026, 10, 29) })).toEqual(date);
  });
  it('todayParts', () => expect(todayParts(new Date(2026, 10, 29))).toEqual({ day: 29, month: 11, year: 2026 }));
  it('ageOn counts completed years', () => {
    const today = new Date(2026, 10, 29);
    expect(ageOn(date, today)).toBe(68);
    expect(ageOn({ day: 29, month: 11, year: 2008 }, today)).toBe(18);
    expect(ageOn({ day: 30, month: 11, year: 2008 }, today)).toBe(17);
  });
});

describe('numberWordsToDigits', () => {
  it.each([
    ['मकान नंबर चार सौ चौदह, गली तीन', 'मकान नंबर 414, गली 3'],
    ['पिन दो दो छह शून्य शून्य एक', 'पिन 226001'],
    ['house number twenty two', 'house number 22'],
    ['रकम 1,50,000 है', 'रकम 1,50,000 है'],
    ['226 001', '226 001'],
    ['गली नंबर बारह, मोहल्ला', 'गली नंबर 12, मोहल्ला'],
    ['', ''],
  ])('%s -> %s', (text, out) => expect(numberWordsToDigits(text)).toBe(out));

  it('knows number words, सौ / हज़ार and डबल', () => {
    for (const w of ['चौदह', 'सौ', 'हज़ार', 'डबल', '414', 'twenty']) expect(isNumberWord(w), w).toBe(true);
    for (const w of ['नंबर', 'गली', 'लाख', 'साथ']) expect(isNumberWord(w), w).toBe(false);
  });
});

describe('parseDigitString: English tens and ones', () => {
  it.each([
    ['twenty two', '22'], ['ninety eight seventy six', '9876'], ['nine eight seventy six five four', '987654'],
    ['twenty', '20'], ['twenty zero', '200'], ['nine hundred eighty one', '981'], ['double nine twenty two', '9922'],
  ])('%s -> %s', (text, digits) => expect(parseDigitString(text)).toBe(digits));
});
