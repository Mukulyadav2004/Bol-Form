// Text evals: every case goes through the REAL app code, the flow engine's own answer handling (commands,
// yes/no intent, validators, number words, the address extractor, choice matching, transliteration), exactly
// as a transcript from Chrome would. Nothing is re-implemented here; the app's modules are loaded with Vite.
//
//   npm run eval                       dev split (the default)
//   node evals/run.js --split heldout  the held-out split (keep it for the final check)
//   node evals/run.js --split all
//   node evals/run.js --source real-bug   only one source (mine, generated, real-bug)
//
// Writes evals/report.md and evals/results/<date>-<commit>-<split>.json (+ a copy of the report beside it).

import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { readAllCases } from './lib/cases.js';
import { scoreCase } from './lib/score.js';
import { renderReport } from './lib/report.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const SPLIT = arg('split', 'dev');
if (!['dev', 'heldout', 'all'].includes(SPLIT)) throw new Error(`--split must be dev, heldout or all (got ${SPLIT})`);

// A fixed "today", so age checks never drift: 8 Dec 2026, 10:00 IST.
const NOW = Date.parse('2026-12-08T10:00:00+05:30');

const root = new URL('..', import.meta.url).pathname;
const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent' });
const load = (path) => server.ssrLoadModule(path);
const { initialState, reduce } = await load('/src/engine/flow.js');
const { FORMS, getForm } = await load('/src/forms/index.js');
const { pickValid } = await load('/src/lib/validators.js');
const { matchCommand } = await load('/src/lib/commands.js');

const answer = (state, alternatives) => reduce(state, { type: 'ANSWER', alternatives, via: 'voice' });

// ---------------------------------------------------------------------------------------------------------
// Starting states, reached the way a person reaches them: start, language, consent, form.

const opening = (() => {
  let s = reduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true, trap: [] });
  s = answer(s, ['हिंदी']);
  return answer(s, ['हाँ']); // now choosing the form
})();
const formStart = Object.fromEntries(FORMS.map((f) => [f.id, reduce(opening, { type: 'CHOOSE_FORM', formId: f.id })]));

/** Answers that make a field's askIf hold ("पता बदला? हाँ" before the address parts). */
function satisfy(cond, values = {}) {
  if (!cond) return values;
  if (cond.all) cond.all.forEach((c) => satisfy(c, values));
  else if (cond.any) satisfy(cond.any[0], values);
  else if (cond.field) {
    const value = 'equals' in cond ? cond.equals : cond.in ? cond.in[0] : 'x';
    values[cond.field] = { value, display: String(value).toUpperCase(), speech: null, text: '', via: 'eval' };
  }
  return values;
}

/** The flow, waiting at `field`'s question (phase field, step ask), with its conditions met. */
function atQuestion(form, field) {
  const values = satisfy(field.askIf);
  return { ...formStart[form.id], fieldId: field.id, step: 'ask', pending: null, attempts: 0, values };
}

// ---------------------------------------------------------------------------------------------------------
// One case through the flow -> an outcome (see lib/score.js)

const spellingSlots = new Set(['gali', 'landmark', 'village', 'district']);
const isSpelling = (field) => !!field && (['name', 'text'].includes(field.type) || (field.type === 'address_part' && spellingSlots.has(field.slot)));

function canonical(field, pending) {
  if (field.type === 'date') return pending.display;
  const v = pending.value;
  if (field.type === 'choice' && (v === 'other' || (Array.isArray(v) && v.length === 1 && v[0] === 'other'))) return `other:${pending.display}`;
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

function runField(form, field, alternatives) {
  const before = atQuestion(form, field);
  const after = answer(before, alternatives);
  if (after.phase === 'field' && after.fieldId === field.id && after.step === 'confirm') {
    const p = after.pending;
    return p.entries
      ? { kind: 'proposed', value: canonical(field, p), display: p.display, entries: entriesOf(p.entries) }
      : { kind: 'proposed', value: canonical(field, p), display: p.display };
  }
  const stored = after.values[field.id];
  if (stored && !before.values[field.id]) {
    if (stored.via === 'skip') return { kind: 'skipped', entries: { [field.id]: null } };
    // Stored without a read-back (yes/no questions), or an address answer accepted in one go.
    return { kind: 'saved', value: canonical(field, stored), display: stored.display };
  }
  return { kind: 're-ask', reason: reasonFor(form, field, alternatives) };
}

/** The answer to a read-back ("आपने कहा: Sita Devi। सही है?"): yes, no, a corrected value, or ask again. */
function runReadback(form, alternatives) {
  const name = form.fields.find((f) => f.type === 'name');
  const before = answer(atQuestion(form, name), ['सीता देवी']);
  const after = answer(before, alternatives);
  if (after.values[name.id]) return { kind: 'saved', value: 'yes', display: 'YES' };
  if (after.fieldId === name.id && after.step === 'ask') return { kind: 'saved', value: 'no', display: 'NO' };
  if (after.step === 'confirm' && after.pending && after.pending.display !== before.pending.display) {
    return { kind: 'proposed', value: `corrected:${after.pending.display}`, display: after.pending.display };
  }
  return { kind: 're-ask', reason: matchCommand(alternatives[0]) ? `command: ${matchCommand(alternatives[0]).type}` : 'yesno unclear' };
}

/** Choosing the form ("री-केवाईसी, पर्ची, या एफ़डी?"). */
function runFormChoice(alternatives) {
  const after = answer(opening, alternatives);
  return after.formId ? { kind: 'saved', value: after.formId, display: after.formId } : { kind: 're-ask', reason: 'form unclear' };
}

function runCase(c) {
  const form = getForm(FORMS, c.form || 'rekyc');
  const alternatives = Array.isArray(c.input) ? c.input : [c.input];
  if (c.field === 'readback') return { outcome: runReadback(form, alternatives), spellingFor: () => false };
  if (c.field === 'form') return { outcome: runFormChoice(alternatives), spellingFor: () => false };
  // "address_sentence": the whole address said at the first address question (the house number).
  const fieldId = c.field === 'address_sentence' ? 'p_house' : c.field;
  const field = form.fields.find((f) => f.id === fieldId);
  if (!field) throw new Error(`${c.id}: no field "${fieldId}" in form ${form.id}`);
  const byId = (id) => form.fields.find((f) => f.id === id);
  return { outcome: runField(form, field, alternatives), spellingFor: (id) => isSpelling(byId(id)) };
}

// ---------------------------------------------------------------------------------------------------------

const SOURCE = arg('source', null); // e.g. --source real-bug
const unlabelled = readAllCases().filter((c) => c.needs_label).length; // real-user cases waiting for a hand label
const cases = readAllCases().filter((c) => !c.needs_label && (SPLIT === 'all' || c.split === SPLIT) && (!SOURCE || c.source === SOURCE));
const results = cases.map((c) => {
  const { outcome, spellingFor } = runCase(c);
  const { result, detail } = scoreCase(c, outcome, { spellingFor });
  return { ...c, outcome, result, detail };
});
await server.close();

const commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
const dirty = execSync('git status --porcelain -- src', { cwd: root }).toString().trim() !== '';
const date = new Date().toISOString().slice(0, 10);
const meta = { date, commit: dirty ? `${commit}+uncommitted` : commit, split: SPLIT, cases: results.length };
const report = renderReport(results, meta);

mkdirSync(new URL('results/', import.meta.url), { recursive: true });
const stem = `${date}-${commit}${dirty ? '-dirty' : ''}-${SPLIT}${SOURCE ? `-${SOURCE}` : ''}`;
writeFileSync(new URL(`results/${stem}.json`, import.meta.url), JSON.stringify({ meta, results }, null, 1) + '\n');
writeFileSync(new URL(`results/${stem}.md`, import.meta.url), report);
writeFileSync(new URL('report.md', import.meta.url), report);

const count = (r) => results.filter((x) => x.result === r).length;
console.log(
  `${results.length} cases (${SPLIT}): ${count('correct')} correct, ${count('near')} near, ${count('safe-failure')} safe failures, ${count('false-accept')} FALSE ACCEPTS`,
);
if (unlabelled) console.log(`${unlabelled} real-user cases skipped: they need a hand label (needs_label)`);
console.log(`-> evals/report.md, evals/results/${stem}.json`);
