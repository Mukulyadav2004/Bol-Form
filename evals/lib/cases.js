// Reading eval cases (evals/cases/*.jsonl) and the owner's CSV.
import { readFileSync, readdirSync } from 'node:fs';
import { assignSplit } from './split.js';

export const CASES_DIR = new URL('../cases/', import.meta.url);

/** The cases in one .jsonl file (one JSON object per line; blank lines skipped). */
export function readCases(file) {
  return readFileSync(new URL(file, CASES_DIR), 'utf8')
    .split('\n')
    .map((line, i) => [line.trim(), i + 1])
    .filter(([line]) => line)
    .map(([line, n]) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        throw new Error(`${file}:${n}: ${e.message}`);
      }
    });
}

// Files added by others that must never be rewritten: their split is computed when they are read (same seed and
// rule as evals/prepare.js, within the file).
export const READ_ONLY = new Set(['neon.jsonl']);

export const caseFiles = () => readdirSync(CASES_DIR).filter((f) => f.endsWith('.jsonl')).sort();

export function readAllCases() {
  return caseFiles().flatMap((f) => (READ_ONLY.has(f) ? assignSplit(readCases(f).map((c) => ({ ...c, split: undefined }))) : readCases(f)));
}

/** Rows of a CSV (quoted cells with commas, "" for a quote, newlines inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') row.push(cell), (cell = '');
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell), rows.push(row), (row = []), (cell = '');
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}
