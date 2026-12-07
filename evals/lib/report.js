// evals/report.md from scored results. Pure: results in, Markdown out.

const RESULTS = ['correct', 'near', 'safe-failure', 'false-accept'];
const pct = (k, n) => (n ? `${((100 * k) / n).toFixed(1)}%` : '–');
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

function table(groups, label) {
  const rows = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  const lines = [
    `| ${label} | cases | correct | near | safe failure | **false accept** | false-accept rate |`,
    '|---|---:|---:|---:|---:|---:|---|',
  ];
  for (const [key, list] of rows) {
    const c = counts(list);
    const fa = c['false-accept'];
    const rate = fa ? `**${pct(fa, list.length)}**` : `0 (≤ ${pct(3, list.length)})`;
    lines.push(`| ${cell(key)} | ${list.length} | ${c.correct} | ${c.near} | ${c['safe-failure']} | ${fa ? `**${fa}**` : 0} | ${rate} |`);
  }
  return lines.join('\n');
}

const groupBy = (list, keysOf) => {
  const map = new Map();
  for (const x of list) for (const k of [].concat(keysOf(x))) map.set(k, [...(map.get(k) || []), x]);
  return map;
};

/** A short name for why a case failed, to group failures. */
function failureType(x) {
  if (x.result === 'false-accept') {
    if (x.detail.startsWith('took a value')) return `${x.field}: took a value where it should have asked again`;
    if (x.detail.startsWith('saved a value')) return `${x.field}: saved a value it must not`;
    if (x.detail.startsWith('skipped')) return `${x.field}: skipped an answer that was given`;
    if (x.detail.includes('(not said)')) return `${x.field}: filled an address part that was not said`;
    if (x.outcome.entries) return `${x.field}: wrong address part`;
    return `${x.field}: wrong value`;
  }
  if (x.result === 'safe-failure') {
    if (x.detail.startsWith('missing')) return `${x.field}: some address parts not found`;
    return `${x.field}: asked again (${x.outcome.reason || x.detail})`;
  }
  return `${x.field}: sound-alike spelling`;
}

function section(list, title) {
  if (!list.length) return `## ${title}\n\nNot run. The held-out split is kept for the final check (\`node evals/run.js --split heldout\`).\n`;
  const c = counts(list);
  const fas = list.filter((x) => x.result === 'false-accept');
  const direct = fas.filter((x) => x.outcome.kind === 'saved').length;
  const out = [];
  out.push(`## ${title}`, '');
  out.push(`**False accepts: ${falseAcceptLine(list)}.** ${fas.length ? `${direct} of them stored straight away (yes/no, no read-back); the rest would be read back first.` : ''}`, '');
  out.push(`| cases | correct | near | safe failure | false accept |`, '|---:|---:|---:|---:|---:|');
  out.push(`| ${list.length} | ${c.correct} (${pct(c.correct, list.length)}) | ${c.near} (${pct(c.near, list.length)}) | ${c['safe-failure']} (${pct(c['safe-failure'], list.length)}) | **${c['false-accept']} (${pct(c['false-accept'], list.length)})** |`, '');
  out.push('### By field', '', table(groupBy(list, (x) => x.field), 'field'), '');
  out.push('### By tag', '', 'A case with several tags counts in each.', '', table(groupBy(list, (x) => x.tags), 'tag'), '');
  out.push('### By source', '', table(groupBy(list, (x) => x.source), 'source'), '');

  out.push(`### False accepts (${fas.length})`, '');
  if (!fas.length) out.push('None.', '');
  else {
    out.push('| id | field | tags | input | expected | got | how | detail |', '|---|---|---|---|---|---|---|---|');
    for (const x of [...fas].sort((a, b) => a.field.localeCompare(b.field) || a.id.localeCompare(b.id))) {
      const got = x.outcome.entries && x.outcome.kind !== 'skipped' ? x.outcome.entries : x.outcome.kind === 'skipped' ? 'skipped (blank)' : x.outcome.value;
      const how = x.outcome.kind === 'saved' ? '**stored, no read-back**' : x.outcome.kind === 'skipped' ? 'skipped' : 'read back';
      out.push(`| ${x.id} | ${x.field} | ${x.tags.join(', ')} | ${cell(show(x.input))} | ${cell(show(x.expected))} | ${cell(show(got))} | ${how} | ${cell(x.detail)} |`);
    }
    out.push('');
  }

  const failures = list.filter((x) => x.result !== 'correct');
  const types = [...groupBy(failures, failureType).entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 15);
  out.push('### Top failure types', '');
  if (!types.length) out.push('None.', '');
  for (const [type, items] of types) {
    out.push(`- **${cell(type)}**: ${items.length} (${items[0].result})`);
    for (const x of items.slice(0, 3)) {
      const got = x.outcome.kind === 're-ask' ? 'asked again' : x.outcome.entries ? show(x.outcome.entries) : show(x.outcome.value);
      out.push(`  - \`${x.id}\` "${cell(show(x.input))}" → ${cell(got)} (expected ${cell(show(x.expected))})`);
    }
  }
  out.push('');
  return out.join('\n');
}

export function renderReport(results, meta) {
  const dev = results.filter((x) => x.split === 'dev');
  const held = results.filter((x) => x.split === 'heldout');
  return [
    '# Bol-Form text evals',
    '',
    `Generated by \`npm run eval\` on ${meta.date}, commit \`${meta.commit}\`, split: **${meta.split}**, ${meta.cases} cases.`,
    '',
    'Each case is one transcript, as Chrome would return it, given to the real flow engine at that question.',
    '- **correct**: the right value (exact, or an accepted spelling variant).',
    '- **near**: a name or place that differs only by a sound-alike rule (PH→F, W→V, EE→I, OO→U, double letters).',
    '- **safe failure**: nothing wrong is kept: it asks again, leaves an optional part blank when it should have asked,',
    '  or finds only some address parts (the rest are asked next).',
    '- **false accept**: a wrong value would be kept. Most are read back first ("आपने कहा … सही है?"), so the person',
    '  can still say no; yes/no answers are stored straight away. The headline metric.',
    '',
    'When there are no false accepts the rate is shown as a 95% upper bound by the rule of three (3/n).',
    '',
    section(dev, 'Dev split'),
    section(held, 'Held-out split'),
  ].join('\n');
}
