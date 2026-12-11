// Research sessions (?session=S1): helpers for the turn log. Pure, except the storage helpers, which take the
// storage object (localStorage in the app) and never throw.
//
// What is kept: only what was said, typed or tapped into the app, how Chrome heard it, and what the app did
// with it. No audio, no names of people beyond what was said, no device details. Keypad entries (customer ID,
// PAN) are masked. Mock data only: speakers read their answers from a card.

export const SESSION_STORE_KEY = 'bolform.sessions';
export const KEEP_SESSIONS = 5;
export const SESSION_FORMAT = 'bol-form-session/1';

/** "?session=S1" -> "S1"; anything but 1-20 letters, digits, - or _ -> null (off). */
export function parseSessionParam(search) {
  const raw = new URLSearchParams(search || '').get('session');
  return raw && /^[A-Za-z0-9_-]{1,20}$/.test(raw.trim()) ? raw.trim() : null;
}

/**
 * One listen, from speech.js's timeline ({ ms, type, detail }, ms from the listen's start): every interim and
 * final text, recognition errors, silent restarts, and two delays measured from the end of the question:
 * to the first speech, and to the final result. `offsetMs` is how long after the question ended the listen
 * started (the half-duplex gap), so both delays count from the end of the question.
 */
export function listenSummary(timeline = [], offsetMs = 0) {
  const texts = (kind) =>
    timeline
      .filter((e) => e.type === 'result' && e.detail.startsWith(kind))
      .map((e) => ({ ms: Math.round(e.ms + offsetMs), text: e.detail.slice(kind.length + 1).replace(/^"|"$/g, '') }));
  const first = (types) => timeline.find((e) => types.includes(e.type));
  const speech = first(['speechstart']) || first(['result']);
  const finals = texts('final');
  const end = [...timeline].reverse().find((e) => e.type === 'end');
  return {
    interim: texts('interim'),
    final: finals,
    errors: timeline.filter((e) => e.type === 'error' && e.detail !== 'aborted').map((e) => e.detail),
    restarts: timeline.filter((e) => e.type === 'restart').length,
    // When the mic was asked to start, and when Chrome really captured (negative: before the question ended)
    questionEndToMicStartMs: first(['listen']) ? Math.round(first(['listen']).ms + offsetMs) : null,
    questionEndToMicOpenMs: first(['audiostart']) ? Math.round(first(['audiostart']).ms + offsetMs) : null,
    questionEndToSpeechStartMs: speech ? Math.round(speech.ms + offsetMs) : null,
    questionEndToFinalMs: finals.length ? Math.round(finals.at(-1).ms) : end ? Math.round(end.ms + offsetMs) : null,
  };
}

/** Digits and letters typed on the keypad are never kept: "123456789" -> "•••••••89" (length kept). */
export const mask = (text) => {
  const s = String(text ?? '');
  return s.length <= 2 ? '•'.repeat(s.length) : '•'.repeat(s.length - 2) + s.slice(-2);
};

/** The file name of an export: S1_2026-12-08_1430.json (local time). */
export function exportFileName(speaker, at) {
  const d = new Date(at);
  const p = (n) => String(n).padStart(2, '0');
  return `${speaker}_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`;
}

// ---------------------------------------------------------------------------------------------------------
// Storage: the last KEEP_SESSIONS sessions, in case the tab closes before the export. Never throws (private
// mode, a full quota, storage turned off).

export function loadSessions(storage) {
  try {
    const list = JSON.parse(storage?.getItem(SESSION_STORE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Store `session` (replacing an older copy with the same id), keeping only the newest KEEP_SESSIONS. */
export function saveSession(storage, session) {
  try {
    const others = loadSessions(storage).filter((s) => s.id !== session.id);
    const list = [...others, session].slice(-KEEP_SESSIONS);
    storage.setItem(SESSION_STORE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function deleteSessions(storage) {
  try {
    storage.removeItem(SESSION_STORE_KEY);
    return true;
  } catch {
    return false;
  }
}
