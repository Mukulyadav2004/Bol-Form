import { describe, it, expect } from 'vitest';
import { REC_ITEMS } from './items.js';
import { parseRow } from './parse.js';

describe('lab items', () => {
  // If Chrome returned exactly the script text, every item with an expectation must parse to it.
  // This catches typos in the expectations before anyone relies on the ✓ column.
  for (const item of REC_ITEMS.filter((i) => i.expect !== undefined)) {
    it(`${item.id}: "${item.say}" -> ${item.expect}`, () => {
      expect(parseRow({ item: item.id, alts: [item.say] }, REC_ITEMS)).toEqual({ text: String(item.expect), ok: '✓' });
    });
  }
});

describe('parseRow', () => {
  it('marks a value found only in a later alternative with ~', () => {
    expect(parseRow({ item: 'A1', alts: ['पांच', '5000'] }, REC_ITEMS)).toEqual({ text: '5 (alt 2: 5000)', ok: '~' });
  });
  it('marks a wrong value with ✗', () => {
    expect(parseRow({ item: 'M1', alts: ['98765 4321'] }, REC_ITEMS)).toEqual({ text: '987654321', ok: '✗' });
  });
  it('shows validator errors, e.g. a name cut off at the pause (B2)', () => {
    expect(parseRow({ item: 'B2', alts: ['मेरा नाम'] }, REC_ITEMS)).toEqual({ text: '✗ name_short', ok: '✗' });
  });
  it('has nothing to say for silence or items without a parser', () => {
    expect(parseRow({ item: 'B1', alts: [] }, REC_ITEMS)).toEqual({ text: '', ok: '' });
    expect(parseRow({ item: 'X1', alts: ['कुछ भी'] }, REC_ITEMS)).toEqual({ text: '', ok: '' });
  });
});
