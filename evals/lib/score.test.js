import { describe, it, expect } from 'vitest';
import { soundAlike, matchSpelling, scoreCase } from './score.js';
import { parseCsv } from './cases.js';

describe('eval scoring', () => {
  it('sound-alike rules: W->V, EE->I, OO->U, PH->F, double letters', () => {
    expect(soundAlike('BALWANT')).toBe(soundAlike('BALVANT'));
    expect(soundAlike('SEETA')).toBe('SITA');
    expect(soundAlike('POONAM')).toBe('PUNAM');
    expect(soundAlike('PHOOL')).toBe('FUL');
    expect(soundAlike('BAREILLY')).toBe('BAREILY');
  });

  it('exact, then accepted variants, then near', () => {
    expect(matchSpelling('SITA DEVI', 'SITA DEVI')).toBe('exact');
    expect(matchSpelling('SEETA DEVI', 'SITA DEVI', ['SEETA DEVI'])).toBe('variant');
    expect(matchSpelling('SEETA DEVEE', 'SITA DEVI')).toBe('near');
    expect(matchSpelling('GITA DEVI', 'SITA DEVI')).toBeNull();
  });

  const spellingFor = (id) => ['name', 'p_city'].includes(id);
  it('a value: correct, near, false accept, safe failure', () => {
    const c = { field: 'name', expected: 'SITA DEVI' };
    expect(scoreCase(c, { kind: 'proposed', value: 'SITA DEVI' }, { spellingFor }).result).toBe('correct');
    expect(scoreCase(c, { kind: 'proposed', value: 'SEETA DEVI' }, { spellingFor }).result).toBe('near');
    expect(scoreCase(c, { kind: 'proposed', value: 'GITA DEVI' }, { spellingFor }).result).toBe('false-accept');
    expect(scoreCase(c, { kind: 're-ask' }, { spellingFor }).result).toBe('safe-failure');
    // no sound-alike rules for choice ids
    expect(scoreCase({ field: 'income', expected: 'lt50k' }, { kind: 'proposed', value: 'lt50k' }).result).toBe('correct');
  });

  it('behaviours: re-ask and must-not-save', () => {
    const reask = { field: 'changed', expected: { behaviour: 're-ask' } };
    expect(scoreCase(reask, { kind: 're-ask' }).result).toBe('correct');
    expect(scoreCase(reask, { kind: 'saved', value: 'no' }).result).toBe('false-accept');
    const noSave = { field: 'mobile', expected: { behaviour: 'must-not-save' } };
    expect(scoreCase(noSave, { kind: 'skipped' }).result).toBe('correct');
    expect(scoreCase(noSave, { kind: 'proposed', value: '98765' }).result).toBe('false-accept');
  });

  it('several ticks compare as a set', () => {
    const c = { field: 'source_funds', expected: ['salary_pension', 'agriculture'] };
    expect(scoreCase(c, { kind: 'proposed', value: ['agriculture', 'salary_pension'] }).result).toBe('correct');
    expect(scoreCase(c, { kind: 'proposed', value: ['salary_pension'] }).result).toBe('false-accept');
  });

  it('address parts: wrong part, part not said, missing part, blank', () => {
    const c = { field: 'p_house', expected: { p_house: '414', p_gali: null, p_city: 'VILLAGE BALEVA' } };
    const ok = { kind: 'proposed', entries: { p_house: '414', p_gali: null, p_city: 'VILLAGE BALEVA' } };
    expect(scoreCase(c, ok, { spellingFor }).result).toBe('correct');
    expect(scoreCase(c, { ...ok, entries: { ...ok.entries, p_city: 'VILLAGE BALEWA' } }, { spellingFor }).result).toBe('near');
    expect(scoreCase(c, { ...ok, entries: { ...ok.entries, p_landmark: 'HAMARA' } }, { spellingFor }).result).toBe('false-accept');
    expect(scoreCase(c, { kind: 'proposed', entries: { p_house: '414' } }, { spellingFor }).result).toBe('safe-failure');
    expect(scoreCase(c, { kind: 'proposed', entries: { ...ok.entries, p_gali: 'GALI HAMARI' } }, { spellingFor }).result).toBe('false-accept');
  });

  it('kept-as-said answers: other:TEXT with sound-alike rules', () => {
    const c = { field: 'occupation', expected: 'other:MAZDOORI' };
    expect(scoreCase(c, { kind: 'proposed', value: 'other:MAZDURI' }).result).toBe('near');
    expect(scoreCase(c, { kind: 'proposed', value: 'self_employed' }).result).toBe('false-accept');
  });

  it('reads the owner CSV, with quoted commas', () => {
    expect(parseCsv('field,input,expected,tags\nname,"जी, रमेश",RAMESH,"clean;filler"\n')).toEqual([
      ['field', 'input', 'expected', 'tags'],
      ['name', 'जी, रमेश', 'RAMESH', 'clean;filler'],
    ]);
  });
});
