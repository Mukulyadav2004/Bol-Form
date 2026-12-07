import { describe, it, expect } from 'vitest';
import { perturb, changeOneLetter, changeOneDigit, parseTrapParam } from './trap.js';
import { initialState, reduce } from '../engine/flow.js';
import { FORMS, getForm } from '../forms/index.js';

const rekyc = getForm(FORMS, 'rekyc');
const field = (id) => rekyc.fields.find((f) => f.id === id);

describe('perturb: a plausible wrong value', () => {
  it('a name with one letter changed', () => {
    expect(changeOneLetter('RAMESH KUMAR')).toBe('REMESH KUMAR');
    expect(perturb(field('name'), { value: 'SITA DEVI', display: 'SITA DEVI' })).toEqual({
      value: 'SETA DEVI', display: 'SETA DEVI', speech: { hi: 'Seta Devi', en: 'Seta Devi' },
    });
  });

  it('an income band one step off (one down for the top band)', () => {
    expect(perturb(field('income'), { value: 'lt50k' })).toMatchObject({ value: '50k_1l', display: '50,000-1 LAC', speech: { hi: 'पचास हज़ार से एक लाख' } });
    expect(perturb(field('income'), { value: 'gt15l' })).toMatchObject({ value: '10_15l' });
  });

  it('another option, one digit changed, the next day', () => {
    expect(perturb(field('residence'), { value: 'owned' }).value).toBe('rental');
    expect(changeOneDigit('9876543210')).toBe('9876553210');
    expect(perturb(field('mobile'), { value: '9876543210' })).toMatchObject({ value: '9876553210', display: '98765 53210' });
    expect(perturb(field('dob'), { value: { day: 15, month: 3, year: 1958 } })).toMatchObject({ display: '16/03/1958' });
  });

  it('no wrong value for yes/no or an address part', () => {
    expect(perturb(field('changed'), { value: 'no' })).toBeNull();
    expect(perturb(field('p_house'), { value: '12' })).toBeNull();
  });

  it('reads the field list from the URL', () => {
    expect(parseTrapParam('?trap=income,name')).toEqual(['income', 'name']);
    expect(parseTrapParam('?debug=1')).toEqual([]);
    expect(parseTrapParam('?trap=name,<script>')).toEqual(['name']);
  });
});

describe('the read-back check in the flow', () => {
  function play(trap, ...answers) {
    let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: 0, canListen: true, trap });
    for (const a of ['हिंदी', 'हाँ', 'री केवाईसी', ...answers]) {
      state = reduce(state, typeof a === 'string' ? { type: 'ANSWER', alternatives: [a], via: 'voice' } : a);
    }
    return state;
  }
  const keypad = { type: 'ANSWER', alternatives: ['123456789'], via: 'keypad' };

  it('is off by default: the read-back says what was heard', () => {
    expect(play([], keypad, 'हाँ', 'सीता देवी').pending.display).toBe('SITA DEVI');
  });

  it('reads back a wrong value once; "नहीं" is noted as caught, then the real value is read back', () => {
    const wrong = play(['name'], keypad, 'हाँ', 'सीता देवी');
    expect(wrong.pending).toMatchObject({ display: 'SETA DEVI', trap: { truth: { display: 'SITA DEVI' } } });
    expect(wrong.turn.say.hi).toMatch(/^आपने कहा: Seta Devi।/);

    const caught = play(['name'], keypad, 'हाँ', 'सीता देवी', 'नहीं');
    expect(caught.trapLog).toEqual([{ field: 'name', shown: 'SETA DEVI', truth: 'SITA DEVI', said: 'no' }]);
    expect(caught).toMatchObject({ step: 'confirm', pending: { display: 'SITA DEVI' }, attempts: 0 });
    expect(caught.pending.trap).toBeUndefined(); // only once per field

    const done = play(['name'], keypad, 'हाँ', 'सीता देवी', 'नहीं', 'हाँ');
    expect(done.values.name.value).toBe('SITA DEVI');
  });

  it('"हाँ" to the wrong value is noted as missed, and the real value is stored anyway', () => {
    const missed = play(['name'], keypad, 'हाँ', 'सीता देवी', 'हाँ');
    expect(missed.trapLog).toEqual([{ field: 'name', shown: 'SETA DEVI', truth: 'SITA DEVI', said: 'yes' }]);
    expect(missed.values.name.value).toBe('SITA DEVI');
    expect(missed.fieldId).toBe('relative_name');
  });

  it('a corrected value said straight away counts as caught', () => {
    const corrected = play(['name'], keypad, 'हाँ', 'सीता देवी', 'सीता देवी शर्मा');
    expect(corrected.trapLog.at(-1)).toMatchObject({ said: 'corrected' });
    expect(corrected.pending.display).toBe('SITA DEVI SHARMA');
  });

  it('other fields are not touched', () => {
    expect(play(['income'], keypad, 'हाँ', 'सीता देवी').pending.display).toBe('SITA DEVI');
  });
});
