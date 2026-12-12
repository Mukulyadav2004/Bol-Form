import { describe, it, expect } from 'vitest';
import { initialState, reduce } from './flow.js';
import { inspectAction } from './inspect.js';
import { FORMS } from '../forms/index.js';

const START = { type: 'START', now: new Date('2026-12-12T10:00:00').getTime() };
const answer = (text, via = 'voice') => (typeof text === 'string' ? { type: 'ANSWER', alternatives: [text], via } : text);
function play(...steps) {
  let state = initialState({ forms: FORMS });
  for (const step of steps) state = reduce(state, answer(step));
  return state;
}
const atName = [START, 'हिंदी', 'हाँ', 'निकासी'];
const atIncome = [START, 'हिंदी', 'हाँ', 'री-केवाईसी', { type: 'EDIT', fieldId: 'income' }];

/** A frozen copy, so any write by the inspector throws. */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe('pipeline inspector (read-only)', () => {
  it('never changes the state, and the app reaches the same next state either way', () => {
    const state = deepFreeze(play(...atName));
    const action = answer('जी मेरा नाम रमेश कुमार है');
    expect(() => inspectAction(state, action)).not.toThrow();
    expect(JSON.stringify(reduce(state, action))).toBe(JSON.stringify(reduce(play(...atName), action)));
  });

  it('measures the processing time with the clock it is given (not a fixed number)', () => {
    let t = 100;
    const row = inspectAction(play(...atName), answer('रमेश कुमार'), { now: () => (t += 7.5) });
    expect(row.ms).toBe(7.5);
  });

  it('a name: raw text, N-best, removed filler, the printed capitals, ACCEPT', () => {
    const action = { type: 'ANSWER', alternatives: ['जी मेरा नाम रमेश कुमार है', 'जी मेरा नाम रमेश कुमार', 'मेरा नाम रमेश'], via: 'voice' };
    const row = inspectAction(play(...atName), action);
    expect(row).toMatchObject({ kind: 'answer', fieldId: 'name', raw: 'जी मेरा नाम रमेश कुमार है', verdict: 'ACCEPT', printed: 'RAMESH KUMAR', cleaned: 'रमेश कुमार' });
    expect(row.alternatives).toHaveLength(3);
    expect(row.removed).toEqual(['जी', 'मेरा', 'नाम', 'है']);
  });

  it('income: correction, range and period are shown; a bare small amount is CLARIFY', () => {
    expect(inspectAction(play(...atIncome), answer('दो नहीं, तीन से चार लाख'))).toMatchObject({ correction: 'kept "तीन से चार लाख"', range: '300000 – 400000', verdict: 'ACCEPT', printed: '3-5 LAC' });
    expect(inspectAction(play(...atIncome), answer('महीने का दस हज़ार'))).toMatchObject({ period: 'month', verdict: 'ACCEPT' });
    expect(inspectAction(play(...atIncome), answer('दस हज़ार'))).toMatchObject({ period: 'none said', verdict: 'CLARIFY', validator: { ok: false, code: 'band_period' } });
  });

  it('a spoken ID number is BLOCKED_ID and never shown', () => {
    const row = inspectAction(play(...atName), answer('मेरा आधार 1234 5678 9012 है'));
    expect(row.verdict).toBe('BLOCKED_ID');
    expect(JSON.stringify(row)).not.toMatch(/1234|5678|9012/);
  });

  it('keypad digits are masked; a failed answer is RE-ASK with the reason', () => {
    const atAccount = play(...atName, 'रमेश कुमार', 'हाँ');
    const keyed = inspectAction(atAccount, answer('123456789012', 'keypad'));
    expect(keyed.raw).toBe('••••••••••••');
    expect(JSON.stringify(keyed)).not.toMatch(/123456789012/);
    expect(inspectAction(play(...atName), answer('पता नहीं'))).toMatchObject({ verdict: 'RE-ASK', validator: { ok: false } });
  });

  it('the third failure is HANDOFF; a read-back answer shows the yes/no reading', () => {
    expect(inspectAction(play(...atName, 'पता नहीं', 'पता नहीं'), answer('पता नहीं')).verdict).toBe('HANDOFF');
    expect(inspectAction(play(...atName, 'रमेश कुमार'), answer('हाँ जी'))).toMatchObject({ step: 'confirm', validator: { readBack: 'yes' }, verdict: 'ACCEPT' });
  });

  it('a recognition error is a row too; other actions are not', () => {
    expect(inspectAction(play(...atName), { type: 'RECOG_ERROR', error: { code: 'network', retry: false } })).toMatchObject({ kind: 'error', error: 'network', verdict: 'HANDOFF' });
    expect(inspectAction(play(...atName), { type: 'YES' })).toBeNull();
  });
});
