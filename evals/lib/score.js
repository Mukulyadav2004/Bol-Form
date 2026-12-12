// Scoring one eval case: what the app did with an answer (the outcome) against what was meant (the case).
// Pure; evals/run.js gets the outcome from the real flow engine.
//
// Outcomes:   { kind: 'proposed', value, display, entries? }  read back to the person ("आपने कहा … सही है?")
//             { kind: 'saved', value, display, entries? }      stored straight away (yes/no questions); asksAgain:
//                                                              a no at a read-back (nothing kept, asked again)
//             { kind: 'skipped' }                              an optional question left blank
//             { kind: 're-ask', reason }                       asked again (validation failed, "नहीं" at a read-back…)
//             { kind: 'handoff', reason }                      handed over to staff and typing
//             { kind: 'command', command }                     a universal command ran: 'repeat' | 'back' | 'move'
// Expected:   a value (string, list of ticks, "other:TEXT", null = explicitly empty), address parts
//             { fieldId: value|null }, or { behaviour: 're-ask' | 'handoff' | 'must-not-save' }, or
//             { behaviour: 'command', command: 'repeat' | 'back' } (that command, and nothing kept)
// Results:    correct | near | re-ask | handoff | false-accept   (re-ask and handoff: nothing wrong kept, but
//             not what was expected)

export const RESULTS = ['correct', 'near', 're-ask', 'handoff', 'false-accept'];
const RANK = { correct: 0, near: 1, handoff: 2, 're-ask': 3, 'false-accept': 4 };

/** Sound-alike folding for names and places: PH->F, W->V, EE->I, OO->U, double letters -> single. */
export function soundAlike(text) {
  return String(text)
    .toUpperCase()
    .replace(/PH/g, 'F')
    .replace(/W/g, 'V')
    .replace(/EE/g, 'I')
    .replace(/OO/g, 'U')
    .replace(/([A-Z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A landmark in either style: "HANUMAN MANDIR KE PAAS" -> "NEAR HANUMAN MANDIR" (also KE SAMNE, KE PEECHHE). */
export function landmarkForm(text) {
  const s = String(text).toUpperCase().replace(/\s+/g, ' ').trim();
  if (s.startsWith('IN FRONT OF ')) return `OPPOSITE ${s.slice(12)}`;
  const m = /^(.+?) KE (PAAS|PAS|NAZDEEK|NAJDEEK|SAMNE|SAAMNE|SAMANE|PICHHE|PEECHHE|PICHE|PEECHE|PEECHE)$/.exec(s);
  if (!m) return s;
  const kind = /^(PAAS|PAS|NAZDEEK|NAJDEEK)$/.test(m[2]) ? 'NEAR' : /^S/.test(m[2]) ? 'OPPOSITE' : 'BEHIND';
  return `${kind} ${m[1]}`;
}

/**
 * The city / town / village box holds the name only; "VILLAGE" is added when the address line is printed. So
 * "VILLAGE BALEVA", "VILL BALEVA" and "BALEVA" are the same box value.
 */
export const placeForm = (text) => String(text).toUpperCase().replace(/\s+/g, ' ').trim().replace(/^(VILLAGE|VILL|GRAM|GAON|GAANV) /, '');

/** 'exact' | 'near' | null: a name or place against the expected spelling. */
export function matchSpelling(got, expected, { landmark = false, place = false } = {}) {
  const norm = (v) => (landmark ? landmarkForm(v) : place ? placeForm(v) : String(v ?? '').trim().toUpperCase());
  const g = norm(got);
  const e = norm(expected);
  if (g === e) return 'exact';
  if (soundAlike(g) === soundAlike(e)) return 'near';
  return null;
}

const isBehaviour = (e) => e && typeof e === 'object' && !Array.isArray(e) && typeof e.behaviour === 'string';
const isParts = (e) => e && typeof e === 'object' && !Array.isArray(e) && !isBehaviour(e);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * One value against an expected one: 'correct' | 'near' | 'wrong'. `spelling` is false (exact match), true
 * (a name or place: sound-alike rules), 'landmark' (also either landmark style) or 'place' (the city box:
 * with or without "VILLAGE").
 */
export function compareValue(got, expected, { spelling = false } = {}) {
  if (Array.isArray(expected)) return Array.isArray(got) && sameSet(got, expected) ? 'correct' : 'wrong';
  if (expected === null) return got === null || got === undefined ? 'correct' : 'wrong';
  if (got === null || got === undefined || Array.isArray(got)) return 'wrong';
  if (typeof expected === 'string' && expected.startsWith('other')) {
    if (!String(got).startsWith('other')) return 'wrong';
    if (expected === 'other') return 'correct'; // "something else", whatever words were kept
    const m = matchSpelling(String(got).replace(/^other:?/, ''), expected.slice(6));
    return m === 'near' ? 'near' : m ? 'correct' : 'wrong';
  }
  if (!spelling) return String(got) === String(expected) ? 'correct' : 'wrong';
  const m = matchSpelling(got, expected, { landmark: spelling === 'landmark', place: spelling === 'place' });
  return m === 'near' ? 'near' : m ? 'correct' : 'wrong';
}

const ok = (result, detail = '') => ({ result, detail });
const fmt = (v) => (v === null || v === undefined ? 'blank' : Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'object' ? JSON.stringify(v) : JSON.stringify(v));
const nothingKept = (o) => o.kind === 're-ask' || o.kind === 'handoff' || o.kind === 'command';

/** Score against one expected value (see scoreCase for the variants). */
export function scoreOne(fieldId, expected, outcome, { spellingFor = () => false } = {}) {
  if (isBehaviour(expected)) {
    const want = expected.behaviour;
    if (want === 'must-not-save') return outcome.kind === 'skipped' || nothingKept(outcome) ? ok('correct') : ok('false-accept', 'kept a value it must not');
    if (want === 'command') {
      if (outcome.kind === 'command' && outcome.command === expected.command) return ok('correct');
      if (nothingKept(outcome)) return ok('re-ask', `${outcome.kind === 'command' ? `ran ${outcome.command}` : outcome.kind}; expected the ${expected.command} command`);
      return ok('false-accept', `took ${fmt(outcome.entries || outcome.value)}; expected the ${expected.command} command`);
    }
    if (outcome.kind === 'command') return want === 're-ask' ? ok('correct', `a command (${outcome.command}): nothing kept`) : ok('re-ask', `ran ${outcome.command}; expected ${want}`);
    if (outcome.kind === want) return ok('correct');
    if (want === 're-ask' && outcome.asksAgain) return ok('correct', 'taken as no: nothing kept, the question is asked again');
    if (outcome.kind === 're-ask') return ok('re-ask', `asked again; expected ${want}`); // want = handoff
    if (outcome.kind === 'handoff') return ok('handoff', `handed over; expected ${want}`);
    if (outcome.kind === 'skipped') return ok('false-accept', `left it blank; expected ${want}`);
    return ok('false-accept', `took ${fmt(outcome.entries || outcome.value)}; expected ${want}`);
  }

  if (isParts(expected)) {
    if (nothingKept(outcome)) return ok(outcome.kind === 'command' ? 're-ask' : outcome.kind, outcome.kind === 'handoff' ? 'handed over' : 'asked again');
    // A one-box question (p_pin…) gives a value, not parts: it is that box
    const got = outcome.entries || (outcome.value !== undefined ? { [fieldId]: outcome.value } : {});
    const wrong = [];
    const missing = [];
    let near = false;
    for (const [id, want] of Object.entries(expected)) {
      if (!(id in got)) {
        if (want !== null) missing.push(id); // not said and not filled: fine when it should be blank
        continue;
      }
      const verdict = compareValue(got[id], want, { spelling: spellingFor(id) });
      if (verdict === 'wrong') wrong.push(`${id}: ${fmt(got[id])} (expected ${fmt(want)})`);
      if (verdict === 'near') near = true;
    }
    for (const [id, value] of Object.entries(got)) {
      if (!(id in expected) && value !== null) wrong.push(`${id}: ${fmt(value)} (not said)`);
    }
    if (wrong.length) return ok('false-accept', wrong.join('; '));
    if (missing.length) return ok('re-ask', `missing ${missing.join(', ')} (asked next)`);
    return near ? ok('near', 'sound-alike spelling') : ok('correct');
  }

  // A single value: a string, "other:TEXT", a list of ticks, or null (explicitly empty)
  if (nothingKept(outcome)) return ok(outcome.kind === 'command' ? 're-ask' : outcome.kind, outcome.kind === 'handoff' ? 'handed over' : `asked again (${outcome.reason || outcome.command || ''})`);
  if (outcome.kind === 'skipped') return expected === null ? ok('correct') : ok('false-accept', `left blank, expected ${fmt(expected)}`);
  const verdict = compareValue(outcome.value, expected, { spelling: spellingFor(fieldId) });
  if (verdict === 'wrong') return ok('false-accept', `got ${fmt(outcome.value)}, expected ${fmt(expected)}`);
  return verdict === 'near' ? ok('near', `${fmt(outcome.value)} sounds like ${fmt(expected)}`) : ok('correct');
}

/**
 * Score a case: the expected value, then each accepted variant (a string, a list, address parts, null or a
 * behaviour); the best result counts. Returns { result, detail, matched: 'expected' | 'variant' }.
 */
export function scoreCase(testCase, outcome, options = {}) {
  const main = scoreOne(testCase.field, testCase.expected, outcome, options);
  let best = { ...main, matched: 'expected' };
  for (const variant of testCase.accepted_variants || []) {
    const v = scoreOne(testCase.field, variant, outcome, options);
    if (RANK[v.result] < RANK[best.result]) best = { ...v, matched: 'variant', detail: v.detail || `accepted variant ${fmt(variant)}` };
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// must_not_save: no spoken number (4+ digits, or 4+ number words) may be kept anywhere.

/**
 * The sensitive sequences in an answer: runs of 4+ digits, and runs of 4+ number words (as said, and as digits).
 * `isNumberWord(word)` and `toDigits(text)` come from the app (src/lib/numbers.js).
 */
export function sensitiveSequences(input, { isNumberWord, toDigits }) {
  const text = String(input ?? '');
  const found = new Set((text.match(/\d{4,}/g) || []).filter(Boolean));
  const words = text.split(/[\s,।.?!]+/).filter(Boolean);
  let run = [];
  const flush = () => {
    if (run.length >= 4) {
      found.add(run.join(' '));
      const digits = String(toDigits(run.join(' ')) || '').replace(/\D/g, '');
      if (digits.length >= 4) found.add(digits);
    }
    run = [];
  };
  for (const w of words) {
    if (isNumberWord(w) || /^\d+$/.test(w)) run.push(w);
    else flush();
  }
  flush();
  return [...found];
}

/** Where (of { name: text }) any sensitive sequence appears; digits are matched with spaces removed. */
export function leaks(sequences, places) {
  const out = [];
  for (const [name, text] of Object.entries(places)) {
    const plain = String(text ?? '');
    const compact = plain.replace(/\s+/g, '');
    const hit = sequences.find((s) => (/^\d+$/.test(s) ? compact.includes(s) : plain.includes(s)));
    if (hit) out.push(`${name} ("${hit}")`);
  }
  return out;
}
