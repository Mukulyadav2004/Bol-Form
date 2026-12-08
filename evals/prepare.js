// Prepares the eval cases:
//   1. imports the owner's cases from evals/cases/mine.csv (columns: field, input, expected, tags) into mine.jsonl;
//   2. gives every case in evals/cases/*.jsonl a split: 70% dev, 30% held-out, stratified by field, fixed seed.
//
//   node evals/prepare.js
//
// The split ranks each field's cases by a seeded hash of their id, so deleting a case moves at most one other
// case across the line, and re-running never reshuffles.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readCases, parseCsv, CASES_DIR, caseFiles, READ_ONLY } from './lib/cases.js';
import { assignSplit } from './lib/split.js';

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

// 2. the split (files in READ_ONLY, like neon.jsonl, are never rewritten: the runner splits them as it reads)
const files = caseFiles().filter((f) => !READ_ONLY.has(f));
const all = assignSplit(files.flatMap((file) => readCases(file).map((c) => ({ ...c, _file: file }))));
for (const file of files) {
  const lines = all.filter((c) => c._file === file).map(({ _file, ...c }) => JSON.stringify(c));
  writeFileSync(new URL(file, CASES_DIR), lines.join('\n') + '\n');
}
const count = (split) => all.filter((c) => c.split === split).length;
console.log(`split: ${count('dev')} dev, ${count('heldout')} held-out (${files.join(', ')}; ${[...READ_ONLY].join(', ')} split when read)`);
