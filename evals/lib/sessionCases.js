// A research session export (bol-form-session/1) + the answer card the speaker read from -> eval cases.
// Pure: no files, no app code beyond the form definitions passed in.
//
// Every voice answer becomes one case: input = what Chrome heard (all alternatives, in Chrome's order),
// expected = the card's value. Answers to a read-back become "readback" cases (expected yes when the value read
// back matches the card, no when it doesn't or was a deliberately wrong one). When what was finally kept differs
// from the card, the speaker may have deviated from the card (said their own answer) or missed a
// misrecognition: those cases get needs_label: true and are skipped by the runner until labelled by hand.

import { compareValue } from './score.js';

const SPELLING_SLOTS = new Set(['gali', 'landmark', 'village', 'district']);
const isSpelling = (f) => !!f && (['name', 'text'].includes(f.type) || (f.type === 'address_part' && SPELLING_SLOTS.has(f.slot)));

/** A logged { value, display } in the form the cases use (see evals/run.js canonical()). */
export function canonical(field, kept) {
  if (!kept) return null;
  if (field?.type === 'date') return kept.display;
  const v = kept.value;
  if (field?.type === 'choice' && (v === 'other' || (Array.isArray(v) && v.length === 1 && v[0] === 'other'))) return `other:${kept.display}`;
  return v;
}

/** Find the card for a session: by speaker in cards.speakers, or the card id given. */
export function cardFor(cards, speaker, cardId = null) {
  const id = cardId || cards.speakers?.[speaker];
  if (!id) throw new Error(`no card for speaker ${speaker}: add "${speaker}": "<card id>" to "speakers" in the cards file, or pass --card`);
  const card = cards.cards?.[id];
  if (!card) throw new Error(`card "${id}" is not in the cards file`);
  return { id, card };
}

export function sessionToCases(session, card, { forms, cardId = null }) {
  const form = forms.find((f) => f.id === session.form);
  if (!form) throw new Error(`form "${session.form}" not found`);
  const fieldById = (id) => form.fields.find((f) => f.id === id);
  const date = String(session.startedAt).slice(0, 10);
  const stem = `ru-${session.speaker}-${date}`;

  // Fields whose kept value differs from the card: deviated, or a misrecognition the speaker missed.
  const differs = new Map();
  for (const [id, kept] of Object.entries(session.values || {})) {
    const field = fieldById(id);
    if (!field || !(id in card) || ['derived', 'keypad', 'pan'].includes(field.type)) continue; // keypad values are masked
    const got = kept?.value === null ? null : canonical(field, kept);
    if (compareValue(got, card[id], { spelling: isSpelling(field) }) === 'wrong') {
      differs.set(id, `kept ${JSON.stringify(got)}, card says ${JSON.stringify(card[id])}: deviated from the card, or a misrecognition they missed`);
    }
  }

  const cases = [];
  const savedBefore = new Set();
  const lastRead = new Map(); // field -> { display, value, trap } of the latest read-back
  let n = 0;
  const push = (c, flagReason) => {
    n += 1;
    cases.push({
      id: `${stem}-${String(n).padStart(3, '0')}`,
      ...c,
      tags: [],
      source: 'real-user',
      speaker: session.speaker,
      card: cardId,
      session: session.id,
      ...(flagReason ? { needs_label: true, label_reason: flagReason } : {}),
    });
  };

  session.turns.forEach((turn, i) => {
    const voice = turn.action === 'ANSWER' && turn.via === 'voice' && Array.isArray(turn.heard) && turn.heard.length;
    const input = voice ? (turn.heard.length === 1 ? turn.heard[0] : turn.heard) : null;
    const meta = { turn: i, outcome_in_session: turn.outcome };

    if (voice && turn.phase === 'choose_form') push({ field: 'form', input, expected: session.form, ...meta });

    if (voice && turn.phase === 'field') {
      const field = fieldById(turn.fieldId);
      if (turn.step === 'confirm') {
        const read = lastRead.get(turn.fieldId);
        if (read && ['keypad', 'pan'].includes(field?.type)) {
          // The number is masked in the log, so whether the read-back was right can't be checked here.
          push({ field: 'readback', input, expected: null, readback_of: turn.fieldId, read_back: read.display, ...meta }, 'keypad value is masked in the log: set expected to yes or no by hand');
        } else if (read) {
          const matches = !read.trap && compareValue(read.value, card[turn.fieldId], { spelling: isSpelling(field) }) !== 'wrong';
          const flag = !(turn.fieldId in card) ? 'no card value for this field' : !read.trap && differs.has(turn.fieldId) ? differs.get(turn.fieldId) : null;
          push({ field: 'readback', input, expected: matches ? 'yes' : 'no', readback_of: turn.fieldId, read_back: read.display, ...meta }, flag);
        }
      } else if (field?.type === 'address_part') {
        // Every part of this address on the card that wasn't stored before this answer.
        const parts = form.fields.filter((f) => f.type === 'address_part' && (f.group ?? null) === (field.group ?? null) && !savedBefore.has(f.id));
        const expected = Object.fromEntries(parts.filter((f) => f.id in card).map((f) => [f.id, card[f.id]]));
        const flags = parts.filter((f) => differs.has(f.id)).map((f) => `${f.id}: ${differs.get(f.id)}`);
        const missing = parts.filter((f) => !(f.id in card)).map((f) => f.id);
        push({ field: turn.fieldId, input, expected, ...meta }, flags.join('; ') || (missing.length ? `no card value for ${missing.join(', ')}` : null));
      } else if (field) {
        const flag = !(turn.fieldId in card) ? 'no card value for this field' : differs.get(turn.fieldId) || null;
        push({ field: turn.fieldId, input, expected: card[turn.fieldId] ?? null, ...meta }, flag);
      }
    }

    // Track read-backs and stored values for the next turns.
    if (turn.phase === 'field' && turn.understood) {
      const field = fieldById(turn.fieldId);
      lastRead.set(turn.fieldId, { display: turn.understood.display, value: canonical(field, turn.understood), trap: !!turn.trap?.shown });
    }
    for (const id of Object.keys(turn.saved || {})) savedBefore.add(id);
  });

  return { cases, flagged: cases.filter((c) => c.needs_label).length };
}
