// The neon cases (evals/cases/neon.jsonl, written by others, never edited) use a few names the app doesn't.
// They are mapped when the cases are read, and the report says so. Pure.

/** neon field -> the app's field (or the runner's pseudo-field). */
export const NEON_FIELDS = {
  p_road: 'p_gali', // "road / street / colony": the Re-KYC gali box
  yesno: 'readback', // a yes/no answer to a read-back ("पता सही है जी")
};

/** neon address-sentence keys -> the Re-KYC permanent address fields. */
export const NEON_ADDRESS_KEYS = { house: 'p_house', road: 'p_gali', landmark: 'p_landmark', city: 'p_city', state: 'p_state', pin: 'p_pin' };

/** neon choice ids -> the app's, per field. */
export const NEON_IDS = {
  id_doc: { voter_id: 'voter', driving_licence: 'driving', nrega_card: 'nrega', npr_letter: 'npr' },
  occupation: { self_employed_professional: 'professional', others: 'other' },
  source_funds: { others: 'other' },
  income: { '1l_3l': '1_3l', '3l_5l': '3_5l', '5l_7_5l': '5_7_5l', '7_5l_10l': '7_5_10l', '10l_15l': '10_15l' },
  residence: { company_provided: 'company' },
  // The app has one "I wish to change" value for the address (with or without the mobile), and 'mobile' for
  // only the mobile number.
  changed: { address: 'yes', both: 'yes' },
};

const mapId = (field, v) => {
  const table = NEON_IDS[field] || {};
  if (Array.isArray(v)) return v.map((x) => table[x] ?? x);
  return typeof v === 'string' && table[v] ? table[v] : v;
};

function mapValue(field, v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (typeof v.behaviour === 'string') return v;
    // address parts
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [NEON_ADDRESS_KEYS[k] ?? k, x]));
  }
  return mapId(field, v);
}

/** A neon case in the app's names (the original id, input and tags are kept). */
export function fromNeon(c) {
  const field = NEON_FIELDS[c.field] ?? c.field;
  const context = c.context ? { ...c.context } : undefined;
  if (context?.field) {
    context.field = NEON_FIELDS[context.field] ?? context.field;
    context.current = mapValue(context.field, context.current);
  }
  if (context?.relation) context.relation = mapId('relation', context.relation);
  // What the expected value is of: the correction's field, or this one.
  const of = field === 'correction' ? context?.field : field;
  return {
    ...c,
    field,
    ...(context ? { context } : {}),
    expected: mapValue(of, c.expected),
    accepted_variants: (c.accepted_variants || []).map((v) => mapValue(of, v)),
  };
}
