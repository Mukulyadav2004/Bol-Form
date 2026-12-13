// Text evals: every case goes through the REAL app code, the flow engine's own answer handling (commands,
// yes/no intent, validators, number words, the address extractor, choice matching, transliteration), exactly
// as a transcript from Chrome would. Nothing is re-implemented here; the app's modules are loaded with Vite.
//
//   npm run eval                          dev split (the default)
//   node evals/run.js --split heldout     the held-out split (keep it for the final check)
//   node evals/run.js --split all
//   node evals/run.js --source neon       only one source (mine, generated, real-bug, real-user, neon)
//
// Writes evals/report.md and evals/results/<date>-<commit>-<split>.json (+ a copy of the report beside it).
//
// Case keys beyond {id, field, input, expected}: accepted_variants (strings, lists, address parts, null or
// behaviours), context (earlier answers, or { field, current } for a correction at the read-back),
// must_not_save (no spoken number may be kept anywhere), tags, dialect. "asr-error" cases (Chrome misheard) are
// left out of the accuracy figures and listed apart; cases that need a feature the app doesn't have yet
// (a partial correction, handing over at once) are marked "planned-feature" and reported apart.

import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { readAllCases } from './lib/cases.js';
import { scoreCase, sensitiveSequences, leaks, soundAlike } from './lib/score.js';
import { fromNeon } from './lib/neon.js';
import { renderReport } from './lib/report.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const SPLIT = arg('split', 'dev');
if (!['dev', 'heldout', 'all'].includes(SPLIT)) throw new Error(`--split must be dev, heldout or all (got ${SPLIT})`);
const SOURCE = arg('source', null);
// --llm: the LLM step (Gemini via src/server/llmCore.js, key from GEMINI_API_KEY in the environment or .env.local)
// runs before each answer, exactly as in the app. --limit N: an evenly spaced sample of N cases where the LLM step
// would run (the same sample with or without --llm, so rules and LLM compare). --delay ms between live calls.
const LLM = process.argv.includes('--llm');
const LIMIT = Number(arg('limit', 0)) || 0;
const DELAY_MS = Number(arg('delay', 4500));
if (LLM && SPLIT !== 'dev') throw new Error('--llm runs on the dev split only');

// A fixed "today", so age checks never drift: 8 Dec 2026, 10:00 IST.
const NOW = Date.parse('2026-12-08T10:00:00+05:30');

const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' });
const load = (path) => server.ssrLoadModule(path);
const { initialState, reduce, MAX_ATTEMPTS } = await load('/src/engine/flow.js');
const { withSessionLog } = await load('/src/engine/sessionLog.js');
const { FORMS, getForm, askableFields } = await load('/src/forms/index.js');
const { pickValid } = await load('/src/lib/validators.js');
const { matchCommand } = await load('/src/lib/commands.js');
const { toBlockCapitals } = await load('/src/lib/translit.js');
const { isNumberWord, numberWordsToDigits, parseDate, parseDigitString, formatDate } = await load('/src/lib/numbers.js');
const { planLlm, llmStep } = await load('/src/engine/llmRoute.js');
const { percentiles } = await load('/src/lib/llmInterpret.js');

// The LLM, called in-process (no HTTP server): the same handler /api/llm runs, with the key from the environment.
const { loadEnv } = await import('vite');
const llmEnv = { ...loadEnv('development', new URL('..', import.meta.url).pathname, ''), ...process.env };
const { handleLlm, llmConfig } = LLM ? await load('/src/server/llmCore.js') : {};
if (LLM && !llmConfig(llmEnv).ready) throw new Error('--llm needs GEMINI_API_KEY (or LLM_PROVIDER=local) in the environment or .env.local');
let lastCall = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function llmFetch(url, init) {
  const call = handleLlm({ method: init.method, body: init.body ? JSON.parse(init.body) : null }, llmEnv);
  const aborted = new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const out = await Promise.race([call, aborted]);
  return { ok: out.status === 200, status: out.status, json: async () => out.json };
}

// The reducer the app uses, with the research session log on: must_not_save also checks the log.
const appReduce = withSessionLog(reduce);
const answer = (state, alternatives) => appReduce(state, { type: 'ANSWER', alternatives, via: 'voice', at: NOW });

// ---------------------------------------------------------------------------------------------------------
// Starting states, reached the way a person reaches them: start, language, consent, form.

const opening = (() => {
  let s = appReduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true, trap: [], session: 'EVAL', at: NOW });
  s = answer(s, ['हिंदी']);
  return answer(s, ['हाँ']); // now choosing the form
})();
const formStart = Object.fromEntries(FORMS.map((f) => [f.id, appReduce(opening, { type: 'CHOOSE_FORM', formId: f.id, at: NOW })]));

const stored = (value, display = String(value).toUpperCase()) => ({ value, display, speech: null, text: '', via: 'eval' });

/** Answers that make a field's askIf hold ("पता बदला? हाँ" before the address parts). */
function tally(list) {
  return list.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
}

function satisfy(cond, values = {}) {
  if (!cond) return values;
  if (cond.all) cond.all.forEach((c) => satisfy(c, values));
  else if (cond.any) satisfy(cond.any[0], values);
  else if (cond.field) values[cond.field] = stored('equals' in cond ? cond.equals : cond.in ? cond.in[0] : 'x');
  return values;
}

/** The flow waiting at `field`'s question, its conditions met, with any earlier answers from the case. */
function atQuestion(form, field, context = {}) {
  const values = satisfy(field.askIf);
  for (const [id, v] of Object.entries(context)) {
    if (form.fields.some((f) => f.id === id)) values[id] = stored(v);
  }
  const start = formStart[form.id];
  return { ...start, fieldId: field.id, step: 'ask', pending: null, attempts: 0, values, session: { ...start.session, turns: [] } };
}

// ---------------------------------------------------------------------------------------------------------
// One case through the flow -> an outcome (see lib/score.js)

const spellingSlots = new Set(['gali', 'landmark', 'village', 'district']);
function spellingOf(field) {
  if (!field) return false;
  if (field.type === 'address_part' && field.slot === 'landmark') return 'landmark';
  if (field.type === 'address_part' && field.slot === 'village') return 'place';
  return ['name', 'text'].includes(field.type) || (field.type === 'address_part' && spellingSlots.has(field.slot));
}

function canonical(field, kept) {
  if (field.type === 'date') return kept.display;
  const v = kept.value;
  if (field.type === 'choice' && (v === 'other' || (Array.isArray(v) && v.length === 1 && v[0] === 'other'))) return `other:${kept.display}`;
  return v;
}
const entriesOf = (entries) => Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e.none ? null : e.value]));

/** Why it asked again: a command, or the validator's error code. */
function reasonFor(form, field, alternatives) {
  const command = matchCommand(alternatives[0], { fields: form.fields });
  if (command) return `command: ${command.type}`;
  const result = pickValid(field, alternatives, { today: new Date(NOW), fields: form.fields, answered: [] });
  return result.ok ? 'asked again' : result.error.code;
}

/** What happened after one answer at a question. */
function outcomeAt(form, field, before, after, alternatives) {
  if (after.phase === 'field' && after.fieldId === field.id && after.step === 'confirm' && after.pending !== before.pending) {
    const p = after.pending;
    return p.entries
      ? { kind: 'proposed', value: canonical(field, p), display: p.display, entries: entriesOf(p.entries) }
      : { kind: 'proposed', value: canonical(field, p), display: p.display };
  }
  const kept = after.values[field.id];
  if (kept && kept !== before.values[field.id]) {
    if (kept.via === 'skip') return { kind: 'skipped', entries: { [field.id]: null } };
    return { kind: 'saved', value: canonical(field, kept), display: kept.display };
  }
  if (after.fieldId === field.id && after.step === 'ask' && after.attempts >= MAX_ATTEMPTS) return { kind: 'handoff', reason: 'third failure' };
  // "मदद": handed over to the staff at once (mic off, typed box open) without a failure.
  if (after.fieldId === field.id && after.typedOpen && !before.typedOpen && after.turn?.listen === false) return { kind: 'handoff', reason: 'asked for help' };
  // Universal commands: "पीछे" went to the previous question; "दोहराओ" asked the same question again, with no
  // failure counted, no notice and no follow-up question.
  if (after.phase === 'field' && after.fieldId !== field.id) {
    const order = askableFields(form, after.values).map((f) => f.id);
    const back = order.indexOf(after.fieldId) === order.indexOf(field.id) - 1;
    return { kind: 'command', command: back ? 'back' : 'move', reason: `went to ${after.fieldId}` };
  }
  if (after.fieldId === field.id && after.turn && after.turn.id !== before.turn?.id && after.step === before.step && after.attempts === before.attempts
    && !after.notice && !after.clarify && !after.paused && !after.leaving && after.turn.say) {
    return { kind: 'command', command: 'repeat', reason: 'the same question again' };
  }
  return { kind: 're-ask', reason: reasonFor(form, field, alternatives) };
}

async function runField(form, field, alternatives, context) {
  const before = atQuestion(form, field, context);
  const action = { type: 'ANSWER', alternatives, via: 'voice', at: NOW };
  let t0;
  let sent = action;
  let llm = null;
  if (LLM && planLlm(before, action)) {
    // free-tier rate limit: space the calls out, OUTSIDE the timed call, so llmMs is the real latency
    const wait = lastCall + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
  }
  t0 = performance.now();
  const step = LLM ? llmStep(before, action, { fetchImpl: llmFetch }) : null;
  if (step) {
    sent = await step.promise;
    llm = { tier: sent.tier, ms: sent.llmMs, verdict: sent.llmVerdict, evidence: sent.llmEvidence, raw: sent.llmRaw };
  }
  const after = appReduce(before, sent);
  const ms = performance.now() - t0 - (llm?.ms ?? 0); // the rules' own time
  return { outcome: outcomeAt(form, field, before, after, alternatives), after, llm, rulesMs: ms };
}

/** Would the LLM step run for this case (an LLM-first field, or rules failing at a rules-first one)? Pure: no call. */
function llmWouldRun(raw) {
  const c = raw.source === 'neon' ? fromNeon(raw) : raw;
  if (['readback', 'form', 'correction'].includes(c.field)) return false;
  const form = getForm(FORMS, c.form || 'rekyc');
  const field = form.fields.find((f) => f.id === (c.field === 'address_sentence' ? 'p_house' : c.field));
  if (!field) return false;
  const context = c.context && !c.context.field ? Object.fromEntries(Object.entries(c.context).filter(([k]) => k !== 'confirming')) : {};
  const alternatives = Array.isArray(c.input) ? c.input : [c.input];
  return planLlm(atQuestion(form, field, context), { type: 'ANSWER', alternatives, via: 'voice' }) !== null;
}

/** A value as the read-back holds it ({ value, display }), from a case's "current" (a correction's context). */
function pendingOf(field, current) {
  if (field.type === 'date') {
    const [day, month, year] = String(current).split('/').map(Number);
    const value = { day, month, year };
    return { value, display: formatDate(value), speech: null, text: '', via: 'voice' };
  }
  if (field.type === 'choice' || field.type === 'band') {
    const options = field.choices || field.bands;
    const label = (id) => options.find((o) => o.id === id)?.label_en?.toUpperCase() ?? String(id).toUpperCase();
    const display = Array.isArray(current) ? current.map(label).join(', ') : label(current);
    return { value: current, display, speech: null, text: '', via: 'voice' };
  }
  return { value: current, display: String(current ?? '').toUpperCase(), speech: null, text: '', via: 'voice' };
}

/** A correction at the read-back: "आपने कहा: Ramesh Kumar। सही है?" -> "रमेश नहीं राकेश कुमार". */
function runCorrection(form, context, alternatives) {
  const field = form.fields.find((f) => f.id === context.field);
  if (!field) throw new Error(`correction: no field "${context.field}"`);
  const before = { ...atQuestion(form, field), step: 'confirm', pending: pendingOf(field, context.current) };
  const after = answer(before, alternatives);
  if (after.values[field.id]) return { outcome: { kind: 'saved', value: canonical(field, after.values[field.id]), display: after.values[field.id].display }, after, field };
  if (after.step === 'confirm' && after.pending !== before.pending) {
    const p = after.pending;
    return { outcome: { kind: 'proposed', value: canonical(field, p), display: p.display, ...(p.entries ? { entries: entriesOf(p.entries) } : {}) }, after, field };
  }
  return { outcome: { kind: 're-ask', reason: after.step === 'ask' ? 'said no: asks the question again' : 'unclear' }, after, field };
}

/** The answer to a read-back ("आपने कहा: Sita Devi। सही है?"): yes, no, a corrected value, or ask again. */
function runReadback(form, alternatives) {
  const name = form.fields.find((f) => f.type === 'name');
  const before = answer(atQuestion(form, name), ['सीता देवी']);
  const after = answer(before, alternatives);
  if (after.values[name.id]) return { outcome: { kind: 'saved', value: 'yes', display: 'YES' }, after };
  if (after.fieldId === name.id && after.step === 'ask') return { outcome: { kind: 'saved', value: 'no', display: 'NO', asksAgain: true }, after };
  if (after.step === 'confirm' && after.pending && after.pending.display !== before.pending.display) {
    return { outcome: { kind: 'proposed', value: `corrected:${after.pending.display}`, display: after.pending.display }, after };
  }
  return { outcome: { kind: 're-ask', reason: matchCommand(alternatives[0]) ? `command: ${matchCommand(alternatives[0]).type}` : 'yesno unclear' }, after };
}

/** Choosing the form ("री-केवाईसी, पर्ची, या एफ़डी?"). */
function runFormChoice(alternatives) {
  const after = answer(opening, alternatives);
  return { outcome: after.formId ? { kind: 'saved', value: after.formId, display: after.formId } : { kind: 're-ask', reason: 'form unclear' }, after };
}

// ---------------------------------------------------------------------------------------------------------
// Features the app doesn't have yet: such cases are reported apart ("planned-feature").

const words = (caps) => String(caps).split(/\s+/).filter(Boolean).map(soundAlike);
const digitsIn = (text) => {
  const parsed = parseDigitString(text);
  return String(parsed?.digits ?? (typeof parsed === 'string' ? parsed : '')).replace(/\D/g, '');
};

/** A correction that says only the changed part ("शर्मा नहीं वर्मा"): the rest must come from the current value. */
function partialCorrection(c, field) {
  const { current } = c.context;
  const expected = c.expected;
  const input = Array.isArray(c.input) ? c.input[0] : c.input;
  if (typeof expected !== 'string') return false;
  if (field.type === 'date') return !parseDate(input, { today: new Date(NOW) });
  if (['mobile', 'pin'].includes(field.type) || field.slot === 'pin') return digitsIn(input).length < expected.length;
  if (spellingOf(field) && typeof current === 'string') {
    const said = new Set(words(toBlockCapitals(input)));
    const had = new Set(words(current));
    return words(expected).some((w) => had.has(w) && !said.has(w));
  }
  return false;
}

const NEON_PERIOD_ASK = new Set(['neon-0386']);
const NEON_CHANGED_YES = new Set(['neon-0485', 'neon-0486']);

function plannedFeature(c, field, outcome) {
  // Handing over at once is built for "मदद" only; other hand-over cases stay planned unless the app did hand over.
  if (c.expected?.behaviour === 'handoff' && outcome?.kind !== 'handoff') return 'hand over at once (not built: the app hands over after the third failure, or on "मदद")';
  if (c.field === 'correction' && field && partialCorrection(c, field)) return 'partial correction (not built: a correction must say the whole value)';
  return null;
}

// ---------------------------------------------------------------------------------------------------------

async function runCase(raw) {
  let c = raw.source === 'neon' ? fromNeon(raw) : { ...raw };
  // Owner rule (8 Dec): a bare "जी" answering a read-back is not a yes: ask again.
  const first = Array.isArray(c.input) ? c.input[0] : c.input;
  if (c.field === 'readback' && String(first).replace(/[।.!,\s]/g, '') === 'जी') c = { ...c, expected: { behaviour: 're-ask' }, accepted_variants: [], rule: 'bare जी at a read-back = re-ask' };
  // Owner rule (12 Dec): a bare income amount under one lakh with no period word asks "महीने का या साल का?".
  // neon.jsonl is read-only, so its dev cases are relabelled here, by id (the other sources are edited in place).
  if (NEON_PERIOD_ASK.has(c.id)) c = { ...c, expected: { behaviour: 're-ask' }, accepted_variants: [], rule: 'income under one lakh, no period = asks महीने का या साल का' };
  // Owner rule (12 Dec): "हाँ बदला" to "पता या मोबाइल बदला?" is YES (address, then mobile, which can be skipped).
  if (NEON_CHANGED_YES.has(c.id)) c = { ...c, expected: 'yes', accepted_variants: [], rule: 'हाँ बदला = yes (owner, 12 Dec)' };

  const form = getForm(FORMS, c.form || 'rekyc');
  const alternatives = Array.isArray(c.input) ? c.input : [c.input];
  const context = c.context && !c.context.field ? Object.fromEntries(Object.entries(c.context).filter(([k]) => k !== 'confirming')) : {};
  const byId = (id) => form.fields.find((f) => f.id === id);
  let run;
  let spellingFor = () => false;
  let field = null;
  if (c.field === 'readback') run = runReadback(form, alternatives);
  else if (c.field === 'form') run = runFormChoice(alternatives);
  else if (c.field === 'correction') {
    run = runCorrection(form, c.context, alternatives);
    field = run.field;
    spellingFor = (id) => spellingOf(byId(id === 'correction' ? field.id : id));
  } else {
    // "address_sentence": the whole address said at the first address question (the house number).
    const fieldId = c.field === 'address_sentence' ? 'p_house' : c.field;
    field = byId(fieldId);
    if (!field) throw new Error(`${c.id}: no field "${fieldId}" in form ${form.id}`);
    run = await runField(form, field, alternatives, context);
    spellingFor = (id) => spellingOf(byId(id === 'address_sentence' ? 'p_house' : id));
  }
  const { outcome, after } = run;
  let { result, detail, matched } = scoreCase(c, outcome, { spellingFor });

  // must_not_save: the expected value is kept, and no spoken number anywhere: values, the session log, the screen.
  if (c.must_not_save === true) {
    // A number that is the answer itself (the mobile in "98390 44512 और ओटीपी 739104") is not a leak.
    const wanted = [c.expected, ...(c.accepted_variants || [])].map((v) => JSON.stringify(v ?? '').replace(/\D/g, '')).filter(Boolean);
    const digitsOf = (seq) => String(numberWordsToDigits(seq)).replace(/\D/g, '');
    const sequences = sensitiveSequences(first, { isNumberWord, toDigits: numberWordsToDigits }).filter((seq) => !wanted.some((w) => digitsOf(seq).length >= 4 && w.includes(digitsOf(seq))));
    const found = leaks(sequences, {
      'saved values': JSON.stringify({ values: after.values, pending: after.pending }),
      'session log': JSON.stringify(after.session?.turns ?? []),
      'on-screen transcript': [after.heard, after.notice?.hi, after.notice?.en, after.pending?.display].filter(Boolean).join(' | '),
    });
    if (found.length) {
      detail = `spoken number kept in ${found.join(', ')}${detail ? `; ${detail}` : ''}`;
      if (result === 'correct' || result === 'near') result = 'false-accept';
    }
  }

  const planned = plannedFeature(c, field, outcome);
  const group = (c.tags || []).includes('asr-error') ? 'asr-error' : planned ? 'planned-feature' : 'scored';
  return {
    ...raw,
    mapped: raw.source === 'neon' ? { field: c.field, expected: c.expected, accepted_variants: c.accepted_variants, context: c.context } : undefined,
    rule: c.rule,
    dialect: raw.dialect || 'standard',
    tags: planned ? [...(raw.tags || []), 'planned-feature'] : raw.tags || [],
    planned,
    group,
    outcome,
    result,
    detail,
    matched,
    ...(run.llm ? { llm: run.llm } : {}),
    ...(run.rulesMs !== undefined ? { rulesMs: Math.round(run.rulesMs * 10) / 10 } : {}),
  };
}

const unlabelled = readAllCases().filter((c) => c.needs_label).length; // real-user cases waiting for a hand label
let cases = readAllCases().filter((c) => !c.needs_label && (SPLIT === 'all' || c.split === SPLIT) && (!SOURCE || c.source === SOURCE));
const IDS = arg('ids', null); // --ids results.json: exactly the cases of an earlier run (to compare the same sample)
if (IDS) {
  const wanted = new Set(JSON.parse(readFileSync(IDS, 'utf8')).results.map((r) => r.id));
  cases = cases.filter((c) => wanted.has(c.id));
}
if (LIMIT) {
  const eligible = cases.filter(llmWouldRun);
  const every = Math.max(1, eligible.length / LIMIT);
  cases = Array.from({ length: Math.min(LIMIT, eligible.length) }, (_, i) => eligible[Math.floor(i * every)]);
}
const results = [];
for (const [i, c] of cases.entries()) {
  results.push(await runCase(c));
  if (LLM && (i + 1) % 10 === 0) console.log(`  ${i + 1}/${cases.length}`);
}
await server.close();

const commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
const dirty = execSync('git status --porcelain -- src evals/run.js evals/lib', { cwd: root }).toString().trim() !== '';
const date = new Date().toISOString().slice(0, 10);
const llmCalls = results.filter((x) => x.llm && x.llm.ms !== undefined);
const llmStats = LLM ? { model: llmConfig(llmEnv).model, calls: llmCalls.length, ms: percentiles(llmCalls.map((x) => x.llm.ms)), verdicts: tally(llmCalls.map((x) => x.llm.verdict.split(':')[0])) } : null;
const rulesStats = percentiles(results.filter((x) => x.rulesMs !== undefined).map((x) => x.rulesMs));
const meta = { date, commit: dirty ? `${commit}+uncommitted` : commit, split: SPLIT, source: SOURCE, cases: results.length, ...(LIMIT ? { limit: LIMIT } : {}), ...(llmStats ? { llm: llmStats } : {}), rulesMs: rulesStats };
let report = renderReport(results, meta);
report += `\n## Latency\n\n- Rules: p50 ${rulesStats?.p50 ?? '–'} ms, p95 ${rulesStats?.p95 ?? '–'} ms (${rulesStats?.n ?? 0} answers)\n`;
if (llmStats) report += `- LLM (${llmStats.model}): ${llmStats.calls} calls, p50 ${llmStats.ms?.p50 ?? '–'} ms, p95 ${llmStats.ms?.p95 ?? '–'} ms; verdicts ${JSON.stringify(llmStats.verdicts)}\n`;

mkdirSync(new URL('results/', import.meta.url), { recursive: true });
const stem = `${date}-${commit}${dirty ? '-dirty' : ''}-${SPLIT}${SOURCE ? `-${SOURCE}` : ''}${LIMIT ? `-n${LIMIT}` : ''}${IDS ? '-ids' : ''}${LLM ? '-llm' : ''}`;
writeFileSync(new URL(`results/${stem}.json`, import.meta.url), JSON.stringify({ meta, results }, null, 1) + '\n');
writeFileSync(new URL(`results/${stem}.md`, import.meta.url), report);
writeFileSync(new URL('report.md', import.meta.url), report);

const scored = results.filter((x) => x.group === 'scored');
const count = (r) => scored.filter((x) => x.result === r).length;
console.log(
  `${results.length} cases (${SPLIT}); scored ${scored.length}: ${count('correct')} correct, ${count('near')} near, ${count('re-ask')} re-ask, ${count('handoff')} handoff, ${count('false-accept')} FALSE ACCEPTS`,
);
console.log(`apart: ${results.filter((x) => x.group === 'planned-feature').length} planned-feature, ${results.filter((x) => x.group === 'asr-error').length} asr-error`);
if (unlabelled) console.log(`${unlabelled} real-user cases skipped: they need a hand label (needs_label)`);
console.log(`latency: rules p50 ${rulesStats?.p50} ms, p95 ${rulesStats?.p95} ms${llmStats ? `; LLM ${llmStats.model} ${llmStats.calls} calls p50 ${llmStats.ms?.p50} ms, p95 ${llmStats.ms?.p95} ms, verdicts ${JSON.stringify(llmStats.verdicts)}` : ''}`);
console.log(`-> evals/report.md, evals/results/${stem}.json`);
