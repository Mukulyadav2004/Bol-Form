// The dev/held-out split: 70/30, stratified by field, ranked by a seeded hash of each case id, so it never
// reshuffles and deleting a case moves at most one other case across the line.
export const SEED = 'bol-form-evals-2026-12-08';
export const DEV_SHARE = 0.7;

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}

/** Sets c.split on every case ('dev' | 'heldout'), field by field, within this list. */
export function assignSplit(cases) {
  const byField = new Map();
  for (const c of cases) byField.set(c.field, [...(byField.get(c.field) || []), c]);
  for (const list of byField.values()) {
    list.sort((a, b) => hash(SEED + a.id) - hash(SEED + b.id) || a.id.localeCompare(b.id));
    const dev = Math.round(list.length * DEV_SHARE);
    list.forEach((c, i) => (c.split = i < dev ? 'dev' : 'heldout'));
  }
  return cases;
}
