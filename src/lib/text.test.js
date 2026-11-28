import { describe, it, expect } from 'vitest';
import { toAsciiDigits, words, wordKey, wordKeys, keyTable } from './text.js';

describe('toAsciiDigits', () => {
  it('converts Devanagari digits', () => expect(toAsciiDigits('मकान १२, पिन २२६००१')).toBe('मकान 12, पिन 226001'));
  it('handles null', () => expect(toAsciiDigits(null)).toBe(''));
});

describe('words', () => {
  it('splits on spaces and punctuation', () => expect(words('हाँ, सही है।')).toEqual(['हाँ', 'सही', 'है']));
  it('keeps decimals and Indian commas inside numbers', () =>
    expect(words('1.5 लाख या ₹1,50,000')).toEqual(['1.5', 'लाख', 'या', '1,50,000']));
  it('splits letters glued to digits', () => expect(words('₹5000रुपये')).toEqual(['5000', 'रुपये']));
  it('splits hyphens and slashes', () => expect(words('fifty-eight 15/03/1958')).toEqual(['fifty', 'eight', '15', '03', '1958']));
  it('splits phone groups', () => expect(words('98765-43210')).toEqual(['98765', '43210']));
  it('converts Devanagari digits first', () => expect(words('१५ मार्च')).toEqual(['15', 'मार्च']));
  it('returns [] for empty input', () => expect(words('  ')).toEqual([]));
});

describe('wordKey', () => {
  const same = [
    ['पांच', 'पाँच'],
    ['हज़ार', 'हजार'],
    ['पंद्रह', 'पन्द्रह'],
    ['सितंबर', 'सितम्बर'],
    ['छः', 'छ'],
    ['हाँ', 'हां'],
    ['करोड़', 'करोड'],
    ['गाज़ियाबाद', 'गाज़ियाबाद'], // precomposed vs decomposed ज़
    ['ऑफिस', 'ओफिस'],
    ['Yes', 'yes'],
  ];
  for (const [a, b] of same) it(`${a} ≡ ${b}`, () => expect(wordKey(a)).toBe(wordKey(b)));

  it('keeps different words apart', () => {
    expect(wordKey('तीस')).not.toBe(wordKey('तैंतीस'));
    expect(wordKey('ना')).not.toBe(wordKey('न'));
  });
});

describe('wordKeys', () => {
  it('maps every word', () => expect(wordKeys('पांच हज़ार')).toEqual([wordKey('पाँच'), wordKey('हजार')]));
});

describe('keyTable', () => {
  it('maps every spelling variant', () => {
    const t = keyTable({ 'पाँच पांच panch': 5 });
    expect(t.get(wordKey('पांच'))).toBe(5);
    expect(t.get('panch')).toBe(5);
  });
  it('throws on a key collision with a different value', () =>
    expect(() => keyTable({ 'पाँच': 5, 'पांच': 6 })).toThrow(/maps to both/));
});
