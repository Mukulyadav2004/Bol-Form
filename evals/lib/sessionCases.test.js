import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sessionToCases, cardFor } from './sessionCases.js';
import { withSessionLog, sessionExport } from '../../src/engine/sessionLog.js';
import { initialState, reduce } from '../../src/engine/flow.js';
import { FORMS } from '../../src/forms/index.js';

const cards = JSON.parse(readFileSync(new URL('../cards/re-kyc-cards.json', import.meta.url), 'utf8'));
const sessionReduce = withSessionLog(reduce);
const T0 = Date.parse('2026-12-08T10:00:00Z');

/** Speaker S1 (card A) through the Re-KYC by voice; strings are voice answers with Chrome's alternatives. */
function session(trap, answers) {
  let state = sessionReduce(initialState({ forms: FORMS }), { type: 'START', now: T0, canListen: true, trap, session: 'S1', at: T0 });
  answers.forEach((a, i) => {
    const action = typeof a === 'string' ? { type: 'ANSWER', alternatives: a.split(' | '), via: 'voice' } : a;
    state = sessionReduce(state, { at: T0 + (i + 1) * 1000, ...action });
  });
  return { ...sessionExport(state), exportedAt: '2026-12-08T10:30:00Z' };
}

const keypad = { type: 'ANSWER', alternatives: ['100200300'], via: 'keypad' };
const S1 = session(
  ['name'],
  [
    'हिंदी', 'हाँ', 'री केवाईसी',
    keypad, 'हाँ',
    'सीता देवी | सीता देवी जी', 'नहीं, गलत', // the trap: "Seta Devi" read back and caught
    'हाँ', // then the real value read back and confirmed
    'राम प्रसाद', 'हाँ',
    'पत्नी', 'हाँ',
    'पंद्रह मार्च उन्नीस सौ अट्ठावन', 'हाँ',
    'महिला', 'हाँ',
    'नहीं', // no PAN (a yes/no: stored without a read-back)
    'आधार कार्ड', 'हाँ',
    'किसान', 'हाँ', // not what the card says (housewife): flagged for a hand label
  ],
);

describe('a session export becomes eval cases', () => {
  it('finds the card by speaker', () => {
    expect(cardFor(cards, 'S1').id).toBe('A');
    expect(() => cardFor(cards, 'S9')).toThrow(/no card for speaker S9/);
  });

  const { cases } = sessionToCases(S1, cards.cards.A, { forms: FORMS, cardId: 'A' });
  const byField = (f) => cases.filter((c) => c.field === f);

  it('every voice answer: input as Chrome heard it, expected from the card, source real-user', () => {
    expect(byField('form')[0]).toMatchObject({ input: 'री केवाईसी', expected: 'rekyc', source: 'real-user', speaker: 'S1', card: 'A' });
    expect(byField('name')[0]).toMatchObject({ input: ['सीता देवी', 'सीता देवी जी'], expected: 'SITA DEVI' });
    expect(byField('relative_name')[0]).toMatchObject({ input: 'राम प्रसाद', expected: 'RAM PRASAD' });
    expect(byField('relation')[0]).toMatchObject({ input: 'पत्नी', expected: 'wo' });
    expect(cases[0].id).toBe('ru-S1-2026-12-08-001');
  });

  it('keypad entries never become cases; their read-back answers wait for a hand label', () => {
    expect(byField('customer_id')).toEqual([]);
    expect(byField('readback').find((c) => c.readback_of === 'customer_id')).toMatchObject({ input: 'हाँ', expected: null, needs_label: true });
    expect(JSON.stringify(cases)).not.toContain('100200300');
  });

  it('read-back answers: no to the wrong (trap) value, yes to the right one', () => {
    const readbacks = byField('readback').filter((c) => c.readback_of === 'name');
    expect(readbacks.map((c) => [c.read_back, c.expected])).toEqual([
      ['SETA DEVI', 'no'],
      ['SITA DEVI', 'yes'],
    ]);
  });

  it('what was kept differs from the card: flagged for a hand label', () => {
    const occupation = byField('occupation')[0];
    expect(occupation).toMatchObject({ input: 'किसान', expected: 'housewife', needs_label: true });
    expect(occupation.label_reason).toMatch(/kept "self_employed", card says "housewife"/);
    expect(byField('name')[0].needs_label).toBeUndefined();
  });
});
