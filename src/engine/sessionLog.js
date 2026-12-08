// Research session log (?session=S1). A pure wrapper around the flow reducer: when a session is on, every
// action that the person caused (an answer, a tap, a recognition error…) adds one turn to state.session.turns,
// built from the state before and after it. Being part of the reducer's result, the log can't miss or repeat a
// step. Off unless START carries a speaker id; demo mode never sends one.
//
// A turn: { at, t, action, phase, fieldId, step, question, via, heard, listen, error, understood, saved,
//           outcome, attempts, trap }
//   outcome  saved | read-back | correction | re-ask | handoff | skipped | moved | recognition-error | next | other
//            (correction: "नहीं" or a new value at the read-back; handoff: the third failure, typing and staff)
//   via      voice | typed | keypad | button  (typed = the typed fallback; keypad = customer ID and PAN)
//   trap     { shown } when a deliberately wrong read-back is given (?trap); { caught } when it is answered

import { MAX_ATTEMPTS } from './flow.js';
import { getForm, usesKeypad } from '../forms/index.js';
import { mask, SESSION_FORMAT } from '../lib/session.js';
import { scrubDeep } from '../lib/privacy.js';

// Actions that are not the person's doing, or say nothing new (timers, opening the typed box, the mic button).
const NOT_LOGGED = new Set(['START', 'INACTIVE', 'STILL_HERE', 'OPEN_TYPED', 'LISTEN', 'RESUME', 'SESSION_DELETE']);

export function withSessionLog(reduce) {
  return function sessionReduce(state, action) {
    if (action.type === 'SESSION_DELETE') return { ...state, session: null };
    const next = reduce(state, action);
    if (action.type === 'START') {
      const speaker = typeof action.session === 'string' && action.session ? action.session : null;
      const at = action.now ?? action.at ?? Date.now();
      return { ...next, session: speaker ? { id: `${speaker}-${at}`, speaker, startedAt: at, turns: [] } : null };
    }
    const session = state.session ?? null;
    if (!session || NOT_LOGGED.has(action.type)) return next === state ? state : { ...next, session };
    // Back at the start screen (finished, timed out, declined): the session is over. Its last copy stays in
    // localStorage (the app saves after every turn) until it is exported or deleted.
    if (next.phase === 'idle') return { ...next, session: null };
    const turn = describeStep(state, action, next, session.startedAt);
    return { ...next, session: { ...session, turns: [...session.turns, turn] } };
  };
}

const fieldOf = (state, id) => (state.formId && id ? getForm(state.forms, state.formId)?.fields.find((f) => f.id === id) : null) || null;
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : v);

/** What a value is kept as in the log: { value, display }, masked for keypad fields. */
function kept(field, v) {
  if (!v) return null;
  if (usesKeypad(field)) return { value: mask(v.value), display: mask(v.value) };
  return { value: plain(v.value), display: v.display ?? '' };
}

/** One turn of the log, from the state before and after an action. */
export function describeStep(prev, action, next, startedAt = prev.startedAt) {
  const field = prev.phase === 'field' ? fieldOf(prev, prev.fieldId) : null;
  const secret = usesKeypad(field);
  const at = action.at ?? null;

  // Values stored or changed by this action (an address answer can store several).
  const saved = {};
  for (const [id, v] of Object.entries(next.values || {})) {
    if (prev.values?.[id] !== v) saved[id] = kept(fieldOf(next, id), v);
  }
  const savedIds = Object.keys(saved);

  let outcome = 'other';
  if (action.type === 'RECOG_ERROR') outcome = 'recognition-error';
  else if (prev.phase === 'field') {
    const same = next.phase === 'field' && next.fieldId === prev.fieldId;
    if (field && savedIds.includes(field.id)) outcome = next.values[field.id].via === 'skip' ? 'skipped' : 'saved';
    else if (savedIds.length) outcome = 'saved';
    else if (same && next.step === 'confirm' && next.pending !== prev.pending) outcome = prev.step === 'confirm' ? 'correction' : 'read-back';
    else if (same && prev.step === 'confirm' && next.step === 'ask') outcome = 'correction';
    else if (same && next.attempts >= MAX_ATTEMPTS && next.attempts > prev.attempts) outcome = 'handoff';
    else if (same) outcome = 're-ask';
    else outcome = 'moved';
  } else if (next.phase !== prev.phase || next.formId !== prev.formId || next.lang !== prev.lang) outcome = 'next';
  else if (next.turn !== prev.turn) outcome = 're-ask';

  const pendingNew = next.step === 'confirm' && next.pending && next.pending !== prev.pending ? next.pending : null;
  const understood = pendingNew ? { value: secret ? mask(pendingNew.value) : plain(pendingNew.value), display: secret ? mask(pendingNew.value) : pendingNew.display } : null;

  let trap = null;
  if (pendingNew?.trap) trap = { shown: pendingNew.display, truth: pendingNew.trap.truth.display };
  if ((next.trapLog?.length || 0) > (prev.trapLog?.length || 0)) {
    const entry = next.trapLog.at(-1);
    trap = { ...(trap || {}), answered: entry.field, said: entry.said, caught: entry.said !== 'yes' };
  }

  // Only what was typed on the keypad is masked; "हाँ" to the customer ID's read-back is kept as said.
  const typedSecret = secret && action.via === 'keypad';
  // A PAN, OTP, account number… said out loud is logged as "•••" (src/lib/privacy.js), like the screen shows it.
  const heard = Array.isArray(action.alternatives) ? action.alternatives.map((a) => (typedSecret ? mask(a) : scrubDeep(String(a)))) : null;
  const say = prev.turn?.say;
  return {
    at,
    t: at !== null && startedAt ? Math.round((at - startedAt) / 100) / 10 : null, // seconds since the start
    action: action.type,
    phase: prev.phase,
    fieldId: prev.phase === 'field' ? prev.fieldId : null,
    step: prev.phase === 'field' ? prev.step : null,
    question: say ? say[prev.lang] ?? say.hi ?? null : null,
    via: action.via ?? (['YES', 'NO', 'COMMAND', 'CHOOSE_FORM', 'SET_LANG', 'EDIT', 'PRINT'].includes(action.type) ? 'button' : action.type === 'ANSWER' ? 'voice' : null),
    heard,
    listen: typedSecret ? null : scrubDeep(action.listen ?? null),
    error: action.error?.code ?? null,
    understood,
    saved: savedIds.length ? saved : null,
    outcome,
    attempts: next.attempts ?? 0,
    trap,
  };
}

/** The export file's contents: the session, plus which form and the values as finally kept (keypad masked). */
export function sessionExport(state) {
  const { session } = state;
  if (!session) return null;
  const form = state.formId ? getForm(state.forms, state.formId) : null;
  const values = {};
  for (const [id, v] of Object.entries(state.values || {})) values[id] = kept(fieldOf(state, id), v);
  return {
    format: SESSION_FORMAT,
    id: session.id,
    speaker: session.speaker,
    startedAt: new Date(session.startedAt).toISOString(),
    exportedAt: null, // filled in at download time
    form: form?.id ?? null,
    lang: state.lang ?? null,
    trapFields: state.trap ?? [],
    trapLog: state.trapLog ?? [],
    values,
    turns: session.turns,
  };
}
