import { describe, it, expect } from 'vitest';
import { withSessionLog, sessionExport } from './sessionLog.js';
import { initialState, reduce } from './flow.js';
import { FORMS } from '../forms/index.js';
import { mapRecognitionError } from '../lib/speech.js';

const sessionReduce = withSessionLog(reduce);
const T0 = Date.parse('2026-12-08T10:00:00Z');

/** Play actions; strings are voice answers. Each action happens one second after the last. */
function play({ session = 'S1', trap = [] } = {}, ...steps) {
  let state = sessionReduce(initialState({ forms: FORMS }), { type: 'START', now: T0, canListen: true, trap, session, at: T0 });
  steps.forEach((s, i) => {
    const action = typeof s === 'string' ? { type: 'ANSWER', alternatives: [s], via: 'voice' } : s;
    state = sessionReduce(state, { at: T0 + (i + 1) * 1000, ...action });
  });
  return state;
}
const opening = ['हिंदी', 'हाँ', 'री केवाईसी'];
const keypad = { type: 'ANSWER', alternatives: ['123456789'], via: 'keypad' };

describe('research session log', () => {
  it('never logs a sensitive number said out loud: heard and the interim texts show "•••"', () => {
    const listen = { interim: [{ ms: 900, text: 'सीता देवी और आधार 1234 5678' }], final: [{ ms: 2100, text: 'सीता देवी और आधार 1234 5678 9012' }] };
    const state = play({}, ...opening, keypad, 'हाँ', { type: 'ANSWER', alternatives: ['सीता देवी और आधार 1234 5678 9012'], via: 'voice', listen });
    const turn = state.session.turns.at(-1);
    expect(turn.heard).toEqual(['सीता देवी और आधार •••']);
    expect(JSON.stringify(state.session)).not.toMatch(/5678/);
  });

  it('is off by default and when START has no speaker (demo mode never sends one)', () => {
    expect(play({ session: null }, ...opening).session).toBeNull();
    expect(play({ session: '' }, ...opening, keypad).session).toBeNull();
  });

  it('logs each turn: question, everything heard, what was understood, the outcome', () => {
    const listen = { interim: [{ ms: 900, text: 'सीता' }], final: [{ ms: 2100, text: 'सीता देवी' }], errors: [], restarts: 0, questionEndToSpeechStartMs: 700, questionEndToFinalMs: 2100 };
    const state = play({}, ...opening, keypad, 'हाँ', { type: 'ANSWER', alternatives: ['सीता देवी', 'सीता देवी जी'], via: 'voice', listen }, 'हाँ');
    const turns = state.session.turns;
    expect(state.session).toMatchObject({ speaker: 'S1', startedAt: T0 });
    expect(turns.map((t) => t.outcome)).toEqual(['next', 'next', 'next', 'read-back', 'saved', 'read-back', 'saved']);

    const name = turns[5];
    expect(name).toMatchObject({
      t: 6,
      fieldId: 'name',
      step: 'ask',
      via: 'voice',
      heard: ['सीता देवी', 'सीता देवी जी'],
      listen,
      understood: { value: 'SITA DEVI', display: 'SITA DEVI' },
      outcome: 'read-back',
      attempts: 0,
    });
    expect(name.question).toMatch(/नाम/);
    expect(turns[6]).toMatchObject({ fieldId: 'name', step: 'confirm', outcome: 'saved', saved: { name: { value: 'SITA DEVI', display: 'SITA DEVI' } } });
  });

  it('never keeps keypad entries (customer ID, PAN): masked, length kept', () => {
    const state = play({}, ...opening, keypad, 'हाँ');
    const [typed, confirmed] = state.session.turns.slice(-2);
    expect(typed).toMatchObject({ fieldId: 'customer_id', via: 'keypad', heard: ['•••••••89'], understood: { value: '•••••••89', display: '•••••••89' }, outcome: 'read-back' });
    expect(confirmed).toMatchObject({ fieldId: 'customer_id', heard: ['हाँ'], outcome: 'saved', saved: { customer_id: { value: '•••••••89' } } });
    expect(JSON.stringify(sessionExport(state))).not.toMatch(/1234|6789/);
  });

  it('a "नहीं" at the read-back is a correction; recognition errors; the third failure is a handoff', () => {
    const state = play(
      {},
      ...opening,
      keypad,
      'हाँ',
      'सीता देवी',
      'नहीं',
      { type: 'RECOG_ERROR', error: mapRecognitionError('network') },
      'मेरा नाम',
      'मेरा नाम',
      'मेरा नाम',
    );
    const outcomes = state.session.turns.slice(5).map((t) => t.outcome);
    expect(outcomes[0]).toBe('read-back');
    expect(outcomes[1]).toBe('correction');
    expect(state.session.turns[7]).toMatchObject({ outcome: 'recognition-error', error: 'network' });
    expect(outcomes.at(-1)).toBe('handoff');
  });

  it('typed answers and buttons are marked by how they came in', () => {
    const state = play({}, ...opening, keypad, { type: 'YES' }, { type: 'ANSWER', alternatives: ['Sita Devi'], via: 'typed' });
    expect(state.session.turns.at(-2)).toMatchObject({ via: 'button', fieldId: 'customer_id', outcome: 'saved' });
    expect(state.session.turns.at(-1)).toMatchObject({ via: 'typed', outcome: 'read-back', understood: { display: 'SITA DEVI' } });
  });

  it('a trap read-back is logged, and whether it was caught', () => {
    const shown = play({ trap: ['name'] }, ...opening, keypad, 'हाँ', 'सीता देवी');
    expect(shown.session.turns.at(-1).trap).toEqual({ shown: 'SETA DEVI', truth: 'SITA DEVI' });
    const caught = play({ trap: ['name'] }, ...opening, keypad, 'हाँ', 'सीता देवी', 'नहीं');
    expect(caught.session.turns.at(-1).trap).toMatchObject({ answered: 'name', said: 'no', caught: true });
    const missed = play({ trap: ['name'] }, ...opening, keypad, 'हाँ', 'सीता देवी', 'हाँ');
    expect(missed.session.turns.at(-1).trap).toMatchObject({ said: 'yes', caught: false });
  });

  it('the export: format, speaker, form, values, turns; deleting drops the log', () => {
    const state = play({}, ...opening, keypad, 'हाँ', 'सीता देवी', 'हाँ');
    expect(sessionExport(state)).toMatchObject({
      format: 'bol-form-session/1',
      speaker: 'S1',
      startedAt: '2026-12-08T10:00:00.000Z',
      form: 'rekyc',
      values: { name: { value: 'SITA DEVI' }, customer_id: { value: '•••••••89' } },
    });
    const deleted = sessionReduce(state, { type: 'SESSION_DELETE' });
    expect(deleted.session).toBeNull();
    expect(sessionReduce(deleted, { type: 'ANSWER', alternatives: ['मोहन लाल'], via: 'voice' }).session).toBeNull();
  });

  it('ends when the flow is back at the start screen', () => {
    const state = play({}, ...opening, { type: 'NEW_FORM' });
    expect(state.phase).toBe('idle');
    expect(state.session).toBeNull();
  });
});
