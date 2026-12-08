#!/usr/bin/env node
// Merge raw Neon responses into one clean evals/cases/neon.jsonl.
// Usage: node evals/merge-neon.js <out.jsonl> <raw1> <raw2> ...   (raw files IN ORDER; later files = patches)
// Rules: every line that is a JSON object with an "id" is a case; when an id appears again, the LAST version wins.
const fs = require('fs');

const [out, ...inputs] = process.argv.slice(2);
if (!out || inputs.length === 0) {
  console.error('Usage: node merge-neon.js <out.jsonl> <raw files in order...>');
  process.exit(1);
}

const cases = new Map();
const invalid = [];
let seen = 0, patched = 0;

for (const file of inputs) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim().replace(/^\d+\t/, ''); // tolerate "123\t" line-number prefixes
    if (!line.startsWith('{"id"')) continue;
    seen++;
    let obj;
    try { obj = JSON.parse(line); } catch (e) { invalid.push(`${file}:${i + 1} ${e.message}`); continue; }
    const missing = ['id', 'field', 'input', 'expected', 'tags'].filter(k => !(k in obj));
    if (missing.length) { invalid.push(`${file}:${i + 1} ${obj.id} missing ${missing.join(',')}`); continue; }
    if (cases.has(obj.id)) patched++;
    cases.set(obj.id, { ...obj, source: 'neon' });
  }
}

const sorted = [...cases.values()].sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(out, sorted.map(c => JSON.stringify(c)).join('\n') + '\n');

// Report
const count = (fn) => sorted.reduce((m, c) => { const k = fn(c); m[k] = (m[k] || 0) + 1; return m; }, {});
const behaviour = (c) => (c.expected && typeof c.expected === 'object' && !Array.isArray(c.expected) && c.expected.behaviour)
  ? c.expected.behaviour : (c.expected === null ? 'null (empty)' : 'value');
const ids = sorted.map(c => Number(c.id.split('-')[1]));
const gaps = [];
for (let n = 1; n <= Math.max(...ids); n++) if (!ids.includes(n)) gaps.push(n);

console.log(`Lines read: ${seen}   Unique cases: ${sorted.length}   Replaced by patches: ${patched}`);
console.log(`Missing ids: ${gaps.length ? gaps.join(', ') : 'none'}`);
console.log(`Invalid lines: ${invalid.length}`); invalid.forEach(x => console.log('  ' + x));
console.log('By field:', count(c => c.field));
console.log('By expected type:', count(behaviour));
console.log('must_not_save:', sorted.filter(c => c.must_not_save).length,
  '| with context:', sorted.filter(c => c.context).length,
  '| asr-error:', sorted.filter(c => c.tags.includes('asr-error')).length);
console.log(`Wrote ${out}`);
