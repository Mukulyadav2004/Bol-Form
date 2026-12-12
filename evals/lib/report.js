// evals/report.md from scored results. Pure: results in, Markdown out.

import { RESULTS } from './score.js';
import { NEON_FIELDS, NEON_IDS, NEON_ADDRESS_KEYS } from './neon.js';

const pct = (k, n) => (n ? `${Math.min(100, (100 * k) / n).toFixed(1)}%` : "–");
const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const show = (v) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

function counts(list) {
  const c = Object.fromEntries(RESULTS.map((r) => [r, 0]));
  for (const x of list) c[x.result]++;
  return c;
}

/** "0 of 640 (95% upper bound 0.47%, rule of three)" or "3 of 640 (0.5%)". */
function falseAcceptLine(list) {
  const n = list.length;
  const fa = counts(list)['false-accept'];
  if (!n) return 'no cases';
  return fa === 0 ? `0 of ${n} (95% upper bound ${pct(3, n)}, rule of three: 3/${n})` : `${fa} of ${n} (${pct(fa, n)})`;
}

const groupBy = (list, keysOf) => {
  const map = new Map();
  for (const x of list) for (const k of [].concat(keysOf(x))) map.set(k, [...(map.get(k) || []), x]);
  return map;
};

function table(groups, label) {
  const rows = [...groups.entries()].sort(([a], [b]) => String(a).localeCompare(String(b)));
  const lines = [`| ${label} | cases | correct | near | re-ask | handoff | **FALSE ACCEPT** | false-accept rate |`, '|---|---:|---:|---:|---:|---:|---:|---|'];
  for (const [key, list] of rows) {
    const c = counts(list);
    const fa = c['false-accept'];
    const rate = fa ? `**${pct(fa, list.length)}**` : `0 (≤ ${pct(3, list.length)})`;
    lines.push(`| ${cell(key)} | ${list.length} | ${c.correct} | ${c.near} | ${c['re-ask']} | ${c.handoff} | ${fa ? `**${fa}**` : 0} | ${rate} |`);
  }
  return lines.join('\n');
}

const gotOf = (x) => {
  if (x.outcome.kind === 're-ask') return `asked again (${x.outcome.reason || ''})`;
  if (x.outcome.kind === 'handoff') return 'handed over';
  if (x.outcome.kind === 'command') return `command: ${x.outcome.command}`;
  if (x.outcome.kind === 'skipped') return 'left blank';
  return show(x.outcome.entries || x.outcome.value);
};
const howOf = (x) => ({ saved: '**stored, no read-back**', proposed: 'read back', skipped: 'left blank' })[x.outcome.kind] || x.outcome.kind;

function faTable(fas) {
  if (!fas.length) return ['None.', ''];
  const out = ['| id | source | field | tags | dialect | input | expected | got | how | detail |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const x of [...fas].sort((a, b) => a.field.localeCompare(b.field) || a.id.localeCompare(b.id))) {
    const expected = x.mapped ? x.mapped.expected : x.expected;
    out.push(`| ${x.id} | ${x.source} | ${x.field} | ${(x.tags || []).join(', ')} | ${x.dialect} | ${cell(show(x.input))} | ${cell(show(expected))} | ${cell(gotOf(x))} | ${howOf(x)} | ${cell(x.detail)} |`);
  }
  out.push('');
  return out;
}

/** A short name for why a case failed, to group failures. */
function failureType(x) {
  const f = x.mapped?.field || x.field;
  if (x.result === 'false-accept') {
    if (x.detail.startsWith('spoken number kept')) return `${f}: a spoken number kept (must_not_save)`;
    if (/; expected (re-ask|handoff)$/.test(x.detail)) return `${f}: took a value where it should have asked again or handed over`;
    if (x.detail.startsWith('kept a value')) return `${f}: kept a value it must not`;
    if (x.detail.startsWith('left blank')) return `${f}: left blank an answer that was given`;
    if (x.detail.includes('(not said)')) return `${f}: filled an address part that was not said`;
    if (x.outcome.entries) return `${f}: wrong address part`;
    return `${f}: wrong value`;
  }
  if (x.result === 're-ask') return x.detail.startsWith('missing') ? `${f}: some address parts not found` : `${f}: asked again (${x.outcome.reason || x.detail})`;
  if (x.result === 'handoff') return `${f}: handed over`;
  return `${f}: sound-alike spelling`;
}

function topFailures(list) {
  const failures = list.filter((x) => x.result !== 'correct');
  const types = [...groupBy(failures, failureType).entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 15);
  const out = ['### Top failure types', ''];
  if (!types.length) out.push('None.');
  for (const [type, items] of types) {
    out.push(`- **${cell(type)}**: ${items.length} (${items[0].result})`);
    for (const x of items.slice(0, 3)) out.push(`  - \`${x.id}\` "${cell(show(x.input))}" → ${cell(gotOf(x))} (expected ${cell(show(x.mapped ? x.mapped.expected : x.expected))})`);
  }
  out.push('');
  return out;
}

function section(all, title) {
  if (!all.length) return `## ${title}\n\nNot run. The held-out split is kept for the final check (\`node evals/run.js --split heldout\`).\n`;
  const list = all.filter((x) => x.group === 'scored');
  const planned = all.filter((x) => x.group === 'planned-feature');
  const asr = all.filter((x) => x.group === 'asr-error');
  const c = counts(list);
  const fas = list.filter((x) => x.result === 'false-accept');
  const direct = fas.filter((x) => x.outcome.kind === 'saved').length;
  const out = [`## ${title}`, ''];
  out.push(
    `${all.length} cases: **${list.length} scored**, ${planned.length} planned-feature and ${asr.length} asr-error reported apart (not in the figures below).`,
    '',
    `**False accepts: ${falseAcceptLine(list)}.** ${fas.length ? `${direct} of them stored straight away (yes/no, no read-back); the rest would be read back first.` : ''}`,
    '',
    '| cases | correct | near | re-ask | handoff | false accept |',
    '|---:|---:|---:|---:|---:|---:|',
    `| ${list.length} | ${c.correct} (${pct(c.correct, list.length)}) | ${c.near} (${pct(c.near, list.length)}) | ${c['re-ask']} (${pct(c['re-ask'], list.length)}) | ${c.handoff} (${pct(c.handoff, list.length)}) | **${c['false-accept']} (${pct(c['false-accept'], list.length)})** |`,
    '',
  );
  out.push('### By source', '', table(groupBy(list, (x) => x.source), 'source'), '');
  out.push('### By field', '', table(groupBy(list, (x) => x.mapped?.field || x.field), 'field'), '');
  out.push('### By tag', '', 'A case with several tags counts in each.', '', table(groupBy(list, (x) => (x.tags.length ? x.tags : ['(none)'])), 'tag'), '');
  out.push('### By dialect', '', table(groupBy(list, (x) => x.dialect), 'dialect'), '');
  out.push(`### False accepts (${fas.length})`, '', ...faTable(fas));
  out.push(...topFailures(list));

  out.push(`### Planned features (${planned.length}, not in the figures above)`, '');
  if (!planned.length) out.push('None.', '');
  else {
    out.push(table(groupBy(planned, (x) => x.planned), 'needs'), '');
    const pfa = planned.filter((x) => x.result === 'false-accept');
    out.push(`False accepts among them (${pfa.length}): a wrong value kept even though the feature is missing.`, '', ...faTable(pfa));
  }
  out.push(`### ASR errors (${asr.length}, not in the figures above)`, '', 'Chrome misheard the words; the read-back is what catches these.', '');
  if (!asr.length) out.push('None.', '');
  else {
    out.push('| id | field | input (as misheard) | expected | got | result |', '|---|---|---|---|---|---|');
    for (const x of asr) out.push(`| ${x.id} | ${x.mapped?.field || x.field} | ${cell(show(x.input))} | ${cell(show(x.mapped ? x.mapped.expected : x.expected))} | ${cell(gotOf(x))} | ${x.result} |`);
    out.push('');
  }
  return out.join('\n');
}

export function renderReport(results, meta) {
  const dev = results.filter((x) => x.split === 'dev');
  const held = results.filter((x) => x.split === 'heldout');
  const ids = Object.entries(NEON_IDS)
    .map(([f, t]) => `${f}: ${Object.entries(t).map(([a, b]) => `${a}→${b}`).join(', ')}`)
    .join('; ');
  return [
    '# Bol-Form text evals',
    '',
    `Generated by \`npm run eval\` on ${meta.date}, commit \`${meta.commit}\`, split: **${meta.split}**${meta.source ? `, source: ${meta.source}` : ''}, ${meta.cases} cases.`,
    '',
    'Each case is one transcript, as Chrome would return it, given to the real flow engine at that question (with any',
    'earlier answers from its context, or at the read-back for a correction).',
    '- **correct**: the expected value, or an accepted variant (a spelling, another value, or a behaviour).',
    '- **near**: a name or place that differs only by a sound-alike rule (PH→F, W→V, EE→I, OO→U, double letters).',
    '  Landmarks match in either style ("NEAR HANUMAN MANDIR" = "HANUMAN MANDIR KE PAAS" = "IN FRONT OF …" for',
    '  OPPOSITE). The city / town / village box holds the name only ("VILLAGE BALEVA" = "BALEVA": the word is added',
    '  when the address line is printed).',
    '- **re-ask** / **handoff**: nothing wrong is kept, but a value (or the other behaviour) was expected. Missing',
    '  address parts count as re-ask (they are asked next).',
    '- **FALSE ACCEPT**: a wrong value would be kept, a value where it should have asked again, a blank where an',
    '  answer was given, or (must_not_save) a spoken number kept in the values, the session log or the on-screen',
    '  transcript (a number that is the expected answer itself, such as the mobile, is allowed). Most are read',
    '  back first ("आपने कहा … सही है?"); yes/no answers are stored straight away.',
    '',
    'Reported apart: **asr-error** cases (Chrome misheard; the read-back catches them) and **planned-feature** cases',
    '(need something not built yet: handing over at once, partial corrections). A bare "जी" at a read-back is',
    'expected to be asked again (owner rule). When there are no false accepts the rate is shown as a 95% upper',
    'bound by the rule of three (3/n).',
    '',
    `Neon cases are mapped to the app's names when read (the file is not edited): fields ${Object.entries(NEON_FIELDS).map(([a, b]) => `${a}→${b}`).join(', ')}; address keys ${Object.entries(NEON_ADDRESS_KEYS).map(([a, b]) => `${a}→${b}`).join(', ')}; ids ${ids}.`,
    '',
    section(dev, 'Dev split'),
    section(held, 'Held-out split'),
  ].join('\n');
}
