// Prepares the eval cases:
//   1. imports the owner's cases from evals/cases/mine.csv (columns: field, input, expected, tags) into mine.jsonl;
//   2. gives every case in evals/cases/*.jsonl a split: 70% dev, 30% held-out, stratified by field, fixed seed.
//
//   node evals/prepare.js
//
// The split ranks each field's cases by a seeded hash of their id, so deleting a case moves at most one other
// case across the line, and re-running never reshuffles.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { readCases, parseCsv, CASES_DIR } from './lib/cases.js';

const SEED = 'bol-form-evals-2026-12-08';
const DEV_SHARE = 0.7;

// 1. mine.csv -> mine.jsonl
const csvPath = new URL('mine.csv', CASES_DIR);
if (existsSync(csvPath)) {
  const rows = parseCsv(readFileSync(csvPath, 'utf8'));
  const [header, ...body] = rows;
  const col = (name) => header.findIndex((h) => h.trim().toLowerCase() === name);
  const at = { field: col('field'), input: col('input'), expected: col('expected'), tags: col('tags') };
  if (Object.values(at).some((i) => i < 0)) throw new Error(`mine.csv needs the columns field, input, expected, tags (found: ${header.join(', ')})`);
  const lines = body
    .filter((r) => r.some((cell) => cell.trim()))
    .map((r, i) => JSON.stringify({
      id: `mine-${String(i + 1).padStart(3, '0')}`,
      field: r[at.field].trim(),
      input: r[at.input].trim(),
      expected: parseExpected(r[at.expected].trim()),
      tags: r[at.tags].split(/[;|,]/).map((t) => t.trim()).filter(Boolean),
      source: 'mine',
    }));
  writeFileSync(new URL('mine.jsonl', CASES_DIR), lines.join('\n') + (lines.length ? '\n' : ''));
  console.log(`mine.csv: ${lines.length} cases imported -> evals/cases/mine.jsonl`);
} else {
  console.log('mine.csv: not found (evals/cases/mine.csv), 0 cases imported');
}

/** "re-ask" / "must-not-save" -> a behaviour; JSON ([…], {…}, "…") as written; anything else as a plain value. */
function parseExpected(raw) {
  if (/^re-?ask$/i.test(raw)) return { behaviour: 're-ask' };
  if (/^must-?not-?save$/i.test(raw)) return { behaviour: 'must-not-save' };
  if (/^[[{"]/.test(raw)) return JSON.parse(raw);
  return raw;
}

// 2. the split
function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}
const files = readdirSync(CASES_DIR).filter((f) => f.endsWith('.jsonl'));
const all = files.flatMap((file) => readCases(file).map((c) => ({ ...c, _file: file })));
const byField = new Map();
for (const c of all) byField.set(c.field, [...(byField.get(c.field) || []), c]);
for (const list of byField.values()) {
  list.sort((a, b) => hash(SEED + a.id) - hash(SEED + b.id) || a.id.localeCompare(b.id));
  const dev = Math.round(list.length * DEV_SHARE);
  list.forEach((c, i) => (c.split = i < dev ? 'dev' : 'heldout'));
}
for (const file of files) {
  const lines = all.filter((c) => c._file === file).map(({ _file, ...c }) => JSON.stringify(c));
  writeFileSync(new URL(file, CASES_DIR), lines.join('\n') + '\n');
}
const count = (split) => all.filter((c) => c.split === split).length;
console.log(`split: ${count('dev')} dev, ${count('heldout')} held-out, over ${byField.size} fields (${files.join(', ')})`);
