import { describe, it, expect } from 'vitest';
import { HINDI_NUMBER_WORDS, numberWordValue } from './numbers.js';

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
