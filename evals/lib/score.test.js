import { describe, it, expect } from 'vitest';
import { soundAlike, matchSpelling, landmarkForm, scoreCase, sensitiveSequences, leaks } from './score.js';
import { fromNeon } from './neon.js';
import { assignSplit } from './split.js';
import { parseCsv } from './cases.js';
import { isNumberWord, numberWordsToDigits } from '../../src/lib/numbers.js';

const spellingFor = (id) => (id === 'p_landmark' ? 'landmark' : ['name', 'p_city', 'p_gali'].includes(id));

describe('eval scoring', () => {
  it('sound-alike rules: W->V, EE->I, OO->U, PH->F, double letters', () => {
    expect(soundAlike('BALWANT')).toBe(soundAlike('BALVANT'));
    expect(soundAlike('SEETA')).toBe('SITA');
    expect(soundAlike('POONAM')).toBe('PUNAM');
    expect(soundAlike('PHOOL')).toBe('FUL');
    expect(soundAlike('BAREILLY')).toBe('BAREILY');
  });

  it('exact, then near; landmarks in either style', () => {
    expect(matchSpelling('SITA DEVI', 'SITA DEVI')).toBe('exact');
    expect(matchSpelling('SEETA DEVEE', 'SITA DEVI')).toBe('near');
    expect(matchSpelling('GITA DEVI', 'SITA DEVI')).toBeNull();
    expect(landmarkForm('HANUMAN MANDIR KE PAAS')).toBe('NEAR HANUMAN MANDIR');
    expect(landmarkForm('POST OFFICE KE SAMNE')).toBe('OPPOSITE POST OFFICE');
    expect(matchSpelling('HANUMAN MANDIR KE PAAS', 'NEAR HANUMAN MANDIR', { landmark: true })).toBe('exact');
    expect(landmarkForm('IN FRONT OF PANCHAYAT BHAWAN')).toBe('OPPOSITE PANCHAYAT BHAWAN');
    expect(matchSpelling('BALEVA', 'VILLAGE BALEVA', { place: true })).toBe('exact');
    expect(matchSpelling('RAMPUR', 'VILL RAMPUR', { place: true })).toBe('exact');
  });

  it('a value: correct, near, false accept, re-ask, handoff', () => {
    const c = { field: 'name', expected: 'SITA DEVI' };
    const r = (outcome) => scoreCase(c, outcome, { spellingFor }).result;
    expect(r({ kind: 'proposed', value: 'SITA DEVI' })).toBe('correct');
    expect(r({ kind: 'proposed', value: 'SEETA DEVI' })).toBe('near');
    expect(r({ kind: 'proposed', value: 'GITA DEVI' })).toBe('false-accept');
    expect(r({ kind: 're-ask' })).toBe('re-ask');
    expect(r({ kind: 'handoff' })).toBe('handoff');
    expect(r({ kind: 'skipped' })).toBe('false-accept');
  });

  it('behaviours: re-ask, handoff, must-not-save; null is explicitly empty', () => {
    const reask = { field: 'changed', expected: { behaviour: 're-ask' } };
    expect(scoreCase(reask, { kind: 're-ask' }).result).toBe('correct');
    expect(scoreCase(reask, { kind: 'saved', value: 'no' }).result).toBe('false-accept');
    expect(scoreCase(reask, { kind: 'skipped' }).result).toBe('false-accept');
    expect(scoreCase({ field: 'readback', expected: { behaviour: 're-ask' } }, { kind: 'saved', value: 'no', asksAgain: true }).result).toBe('correct');
    const handoff = { field: 'dob', expected: { behaviour: 'handoff' } };
    expect(scoreCase(handoff, { kind: 'handoff' }).result).toBe('correct');
    expect(scoreCase(handoff, { kind: 're-ask' }).result).toBe('re-ask');
    expect(scoreCase({ field: 'mobile', expected: { behaviour: 'must-not-save' } }, { kind: 'skipped' }).result).toBe('correct');
    const empty = { field: 'p_house', expected: null };
    expect(scoreCase(empty, { kind: 'skipped' }).result).toBe('correct');
    expect(scoreCase(empty, { kind: 'proposed', value: '12' }).result).toBe('false-accept');
  });

  it('accepted variants of every kind: a string, a list, a behaviour, null', () => {
    const c = { field: 'residence', expected: 'ancestral', accepted_variants: ['owned', { behaviour: 're-ask' }] };
    expect(scoreCase(c, { kind: 'proposed', value: 'owned' })).toMatchObject({ result: 'correct', matched: 'variant' });
    expect(scoreCase(c, { kind: 're-ask' })).toMatchObject({ result: 'correct', matched: 'variant' });
    expect(scoreCase(c, { kind: 'proposed', value: 'rental' }).result).toBe('false-accept');
    const funds = { field: 'source_funds', expected: ['salary_pension'], accepted_variants: [['other']] };
    expect(scoreCase(funds, { kind: 'proposed', value: ['other'] }).result).toBe('correct');
    const house = { field: 'p_house', expected: { behaviour: 're-ask' }, accepted_variants: [null] };
    expect(scoreCase(house, { kind: 'skipped' }).result).toBe('correct');
  });

  it('several ticks compare as a set; "other" matches anything kept as said', () => {
    const c = { field: 'source_funds', expected: ['salary_pension', 'agriculture'] };
    expect(scoreCase(c, { kind: 'proposed', value: ['agriculture', 'salary_pension'] }).result).toBe('correct');
    expect(scoreCase(c, { kind: 'proposed', value: ['salary_pension'] }).result).toBe('false-accept');
    expect(scoreCase({ field: 'occupation', expected: 'other' }, { kind: 'proposed', value: 'other:MAZDOORI' }).result).toBe('correct');
    expect(scoreCase({ field: 'occupation', expected: 'other:MAZDOORI' }, { kind: 'proposed', value: 'other:MAZDURI' }).result).toBe('near');
  });

  it('address parts: wrong part, part not said, missing part, blank parts', () => {
    const c = { field: 'p_house', expected: { p_house: '414', p_gali: null, p_city: 'VILLAGE BALEVA', p_landmark: 'NEAR RAM MANDIR' } };
    const ok = { kind: 'proposed', entries: { p_house: '414', p_city: 'VILLAGE BALEVA', p_landmark: 'RAM MANDIR KE PAAS' } };
    expect(scoreCase(c, ok, { spellingFor }).result).toBe('correct'); // gali blank and not filled: fine
    expect(scoreCase(c, { ...ok, entries: { ...ok.entries, p_city: 'VILLAGE BALEWA' } }, { spellingFor }).result).toBe('near');
    expect(scoreCase(c, { ...ok, entries: { ...ok.entries, p_state: 'BIHAR' } }, { spellingFor }).result).toBe('false-accept');
    expect(scoreCase(c, { kind: 'proposed', entries: { p_house: '414' } }, { spellingFor }).result).toBe('re-ask');
    expect(scoreCase({ field: 'p_pin', expected: { p_pin: '250001' } }, { kind: 'proposed', value: '250001' }).result).toBe('correct');
  });

  it('must_not_save: finds spoken numbers (digits and number words) and where they were kept', () => {
    const helpers = { isNumberWord, toDigits: numberWordsToDigits };
    expect(sensitiveSequences('आधार नंबर 1234 5678 9012', helpers)).toEqual(['1234', '5678', '9012']);
    expect(sensitiveSequences('पैन ABCDE1234F', helpers)).toEqual(['1234']);
    const words = sensitiveSequences('नंबर है नौ आठ सात छह पांच', helpers);
    expect(words).toContain('नौ आठ सात छह पांच');
    expect(words).toContain('98765');
    expect(sensitiveSequences('आधार कार्ड है', helpers)).toEqual([]);
    expect(leaks(['98765'], { values: '{"id_doc":"aadhaar"}', screen: 'मेरा नंबर 98 765' })).toEqual(['screen ("98765")']);
  });

  it('neon names are mapped to the app (the file is never edited)', () => {
    expect(fromNeon({ field: 'id_doc', expected: 'voter_id', accepted_variants: [], source: 'neon' }).expected).toBe('voter');
    expect(fromNeon({ field: 'changed', expected: 'both', accepted_variants: ['address'], source: 'neon' })).toMatchObject({ expected: 'yes', accepted_variants: ['yes'] });
    expect(fromNeon({ field: 'address_sentence', expected: { house: '42', road: 'GANDHI NAGAR', city: 'JAIPUR' }, accepted_variants: [], source: 'neon' }).expected).toEqual({ p_house: '42', p_gali: 'GANDHI NAGAR', p_city: 'JAIPUR' });
    expect(fromNeon({ field: 'yesno', expected: 'yes', accepted_variants: [], source: 'neon' }).field).toBe('readback');
    expect(fromNeon({ field: 'correction', expected: '1_3l', accepted_variants: [], context: { field: 'income', current: '1l_3l' }, source: 'neon' })).toMatchObject({ context: { current: '1_3l' } });
  });

  it('the split: 70/30 within each field, the same every time', () => {
    const cases = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, field: i < 10 ? 'a' : 'b' }));
    const once = assignSplit(cases.map((c) => ({ ...c }))).map((c) => c.split);
    expect(once.slice(0, 10).filter((s) => s === 'dev').length).toBe(7);
    expect(assignSplit(cases.map((c) => ({ ...c }))).map((c) => c.split)).toEqual(once);
  });

  it('reads the owner CSV, with quoted commas', () => {
    expect(parseCsv('field,input,expected,tags\nname,"जी, रमेश",RAMESH,"clean;filler"\n')).toEqual([
      ['field', 'input', 'expected', 'tags'],
      ['name', 'जी, रमेश', 'RAMESH', 'clean;filler'],
    ]);
  });
});
