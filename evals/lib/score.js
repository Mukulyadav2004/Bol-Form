// Scoring one eval case: what the app did with an answer (the outcome) against what was meant (the case).
// Pure; evals/run.js gets the outcome from the real flow engine.
//
// Outcomes:   { kind: 'proposed', value, display, entries? }  read back to the person ("आपने कहा … सही है?")
//             { kind: 'saved', value, display }                stored straight away (yes/no questions)
//             { kind: 'skipped' }                              an optional question left blank
//             { kind: 're-ask', reason }                       asked again (validation failed, a command, …)
// Results:    correct | near | safe-failure | false-accept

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

/** 'exact' | 'variant' | 'near' | null: a name or place against the expected spelling and its variants. */
export function matchSpelling(got, expected, variants = []) {
  const g = String(got ?? '').trim().toUpperCase();
  if (g === String(expected).toUpperCase()) return 'exact';
  if (variants.some((v) => g === String(v).toUpperCase())) return 'variant';
  const folded = soundAlike(g);
  if ([expected, ...variants].some((v) => soundAlike(v) === folded)) return 'near';
  return null;
}

const isBehaviour = (e) => e && typeof e === 'object' && !Array.isArray(e) && typeof e.behaviour === 'string';
const isParts = (e) => e && typeof e === 'object' && !Array.isArray(e) && !isBehaviour(e);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * One value against the expected one. `spelling` says whether sound-alike rules apply (names, places, text
 * kept as said). Returns 'correct' | 'near' | 'wrong'.
 */
export function compareValue(got, expected, { spelling = false, variants = [] } = {}) {
  if (Array.isArray(expected)) return Array.isArray(got) && sameSet(got, expected) ? 'correct' : 'wrong';
  if (expected === null) return got === null || got === undefined ? 'correct' : 'wrong';
  if (got === null || got === undefined || Array.isArray(got)) return 'wrong';
  if (typeof expected === 'string' && expected.startsWith('other:')) {
    if (!String(got).startsWith('other:')) return 'wrong';
    const m = matchSpelling(String(got).slice(6), expected.slice(6), variants.map((v) => String(v).replace(/^other:/, '')));
    return m === 'near' ? 'near' : m ? 'correct' : 'wrong';
  }
  if (!spelling) return String(got) === String(expected) || variants.includes(String(got)) ? 'correct' : 'wrong';
  const m = matchSpelling(got, expected, variants);
  return m === 'near' ? 'near' : m ? 'correct' : 'wrong';
}

/**
 * Score a case. `canonical` turns an outcome's value into the form the cases use (see run.js); `entries` is
 * { fieldId: value|null } for address answers; `spellingFor(fieldId)` says which fields are names or places.
 * Returns { result, detail }.
 */
export function scoreCase(testCase, outcome, { spellingFor = () => false } = {}) {
  const { expected, accepted_variants: variants = [] } = testCase;
  const nothingSaved = outcome.kind === 're-ask' || outcome.kind === 'skipped';

  if (isBehaviour(expected)) {
    if (expected.behaviour === 'must-not-save') return nothingSaved ? ok('correct') : bad('false-accept', 'saved a value it must not');
    // re-ask
    if (outcome.kind === 're-ask') return ok('correct');
    if (outcome.kind === 'skipped') return bad('safe-failure', 'skipped instead of asking again');
    return bad('false-accept', 'took a value where it should have asked again');
  }

  if (isParts(expected)) {
    if (outcome.kind === 're-ask') return bad('safe-failure', 'asked again');
    const got = outcome.entries || {};
    const wrong = [];
    const missing = [];
    let near = false;
    for (const [id, want] of Object.entries(expected)) {
      if (!(id in got)) {
        missing.push(id);
        continue;
      }
      const verdict = compareValue(got[id], want, { spelling: spellingFor(id), variants });
      if (verdict === 'wrong') wrong.push(`${id}: ${fmt(got[id])} (expected ${fmt(want)})`);
      if (verdict === 'near') near = true;
    }
    for (const [id, value] of Object.entries(got)) {
      if (!(id in expected) && value !== null) wrong.push(`${id}: ${fmt(value)} (not said)`);
    }
    if (wrong.length) return bad('false-accept', wrong.join('; '));
    if (missing.length) return bad('safe-failure', `missing ${missing.join(', ')} (asked later)`);
    return near ? bad('near', 'sound-alike spelling') : ok('correct');
  }

  // A single value (string, "other:TEXT", or an array of ticks)
  if (outcome.kind === 're-ask') return bad('safe-failure', 'asked again');
  if (outcome.kind === 'skipped') return bad('false-accept', 'skipped an answer that was given');
  const verdict = compareValue(outcome.value, expected, { spelling: spellingFor(testCase.field), variants });
  if (verdict === 'wrong') return bad('false-accept', `got ${fmt(outcome.value)}, expected ${fmt(expected)}`);
  return verdict === 'near' ? bad('near', `${fmt(outcome.value)} sounds like ${fmt(expected)}`) : ok('correct');
}

const ok = (result) => ({ result, detail: '' });
const bad = (result, detail) => ({ result, detail });
const fmt = (v) => (v === null ? 'blank' : Array.isArray(v) ? `[${v.join(', ')}]` : JSON.stringify(v));
