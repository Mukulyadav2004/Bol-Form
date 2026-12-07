import { describe, it, expect } from 'vitest';
import { conditionHolds, isActive, askableFields, printText, FORMS } from './index.js';
import { initialState, reduce } from '../engine/flow.js';

const v = (value) => ({ value, display: String(value).toUpperCase() });

describe('conditionHolds', () => {
  const values = { changed: v('yes'), same: v('no'), kind: v('b') };
  it.each([
    [undefined, true],
    [{ field: 'changed', equals: 'yes' }, true],
    [{ field: 'changed', equals: 'no' }, false],
    [{ field: 'missing', equals: 'yes' }, false], // not answered yet: not asked
    [{ field: 'kind', in: ['a', 'b'] }, true],
    [{ all: [{ field: 'changed', equals: 'yes' }, { field: 'same', equals: 'no' }] }, true],
    [{ all: [{ field: 'changed', equals: 'yes' }, { field: 'same', equals: 'yes' }] }, false],
    [{ any: [{ field: 'same', equals: 'yes' }, { field: 'kind', equals: 'b' }] }, true],
    [{ not: { field: 'changed', equals: 'yes' } }, false],
  ])('%j -> %s', (cond, holds) => expect(conditionHolds(cond, values)).toBe(holds));

  it('refuses a condition it does not understand', () => {
    expect(() => conditionHolds({ field: 'x', bigger: 3 }, values)).toThrow(/unknown condition/);
  });
});

// A small form: "extra" is asked only when "kind" is a.
const form = {
  id: 'cond',
  title_en: 'Conditional test',
  title_hi: 'टेस्ट',
  choice: { label_hi: 'टेस्ट', label_en: 'Test', keywords: ['test'] },
  fields: [
    {
      id: 'kind', type: 'choice', required: true, label_en: 'Kind', label_hi: 'प्रकार',
      question_hi: 'ए या बी?', question_en: 'A or B?', help_hi: 'ए या बी।', help_en: 'A or B.',
      choices: [
        { id: 'a', label_hi: 'ए', label_en: 'Apple', keywords: ['apple'] },
        { id: 'b', label_hi: 'बी', label_en: 'Banana', keywords: ['banana'] },
      ],
    },
    {
      id: 'extra', type: 'name', required: true, askIf: { field: 'kind', equals: 'a' }, label_en: 'Extra', label_hi: 'और',
      question_hi: 'नाम?', question_en: 'Name?', help_hi: 'नाम।', help_en: 'Name.',
    },
    {
      id: 'last', type: 'name', required: true, label_en: 'Last', label_hi: 'आख़िरी',
      question_hi: 'आख़िरी नाम?', question_en: 'Last name?', help_hi: 'नाम।', help_en: 'Name.',
    },
  ],
  print: { title_en: 'TEST', title_hi: 'टेस्ट', rows: [[{ field: 'extra', boxes: 10 }]], signature_en: 'Sign', signature_hi: 'हस्ताक्षर' },
};

function play(...answers) {
  let state = reduce(initialState({ forms: [form] }), { type: 'START', now: 0, canListen: true });
  for (const a of ['हिंदी', 'हाँ', 'test', ...answers]) {
    state = reduce(state, typeof a === 'string' ? { type: 'ANSWER', alternatives: [a], via: 'voice' } : a);
  }
  return state;
}

describe('askIf in the flow', () => {
  it('skips a question whose condition does not hold, and asks it when it does', () => {
    expect(play('banana', 'हाँ').fieldId).toBe('last');
    expect(play('apple', 'हाँ').fieldId).toBe('extra');
  });

  it('counts, shows and prints only the active fields', () => {
    const b = play('banana', 'हाँ').values;
    expect(askableFields(form, b).map((f) => f.id)).toEqual(['kind', 'last']);
    expect(askableFields(form).map((f) => f.id)).toEqual(['kind', 'extra', 'last']);

    // Answered while active, then the condition changed: kept, but no longer shown or printed.
    const changed = { kind: v('b'), extra: { value: 'RAM', display: 'RAM' } };
    expect(isActive(form.fields[1], changed)).toBe(false);
    expect(printText(form.fields[1], changed, 0)).toBe('');
    expect(printText(form.fields[1], { ...changed, kind: v('a') }, 0)).toBe('RAM');
  });

  it('existing forms have no askIf on any field they had before', () => {
    for (const f of FORMS.filter((x) => x.id !== 'rekyc')) {
      for (const field of f.fields) expect(field.askIf, `${f.id}.${field.id}`).toBeUndefined();
    }
  });
});
