// Numbers that must never be kept (CLAUDE.md rule 5): a PAN, an OTP, an ATM PIN, a bank account number, a
// customer ID or an Aadhaar number said out loud, at any question. scrubSensitive() replaces them with "•••"
// before the answer is read, shown, logged or stored, and says whether it did (the app then asks the person not
// to say such numbers). Pure, no browser APIs.
//
// A number is sensitive when
//   - it has the shape of a PAN (5 letters, 4 digits, 1 letter), or
//   - it comes just after a word that names one (आधार, पैन, ओटीपी, एटीएम पिन, खाता नंबर, account, customer id…)
//     and has 4 or more digits, or
//   - it has 11 to 18 digits (no field that is spoken takes that many; 0 or 91 + a mobile number is allowed).
// A postal PIN code is not an ATM PIN: "पिन" alone counts only with exactly 4 digits, never before "कोड".

import { isNumberWord, parseDigitString } from './numbers.js';
import { wordKey, wordKeys } from './text.js';

export const SCRUBBED = '•••';

const PAN = /(^|[^\p{L}\p{N}])([a-z]{5}\s?\d{4}\s?[a-z])(?=$|[^\p{L}\p{N}])/giu;
const keys = (words) => new Set(wordKeys(words));
const KEYWORDS = keys('आधार आधारकार्ड aadhaar aadhar adhar पैन pan ओटीपी otp एटीएम atm खाता खाते khata अकाउंट एकाउंट account a/c सीवीवी cvv पासवर्ड password कस्टमर customer सीआईएफ cif');
const PIN = keys('पिन pin');
const PIN_CODE = keys('कोड code');
// Words that may come between the name of the number and the number: "आधार कार्ड नंबर है", "OTP आया है".
const BETWEEN = 3;
const CLAUSE_END = /[,।॥;!?]$/u;
const BREAKS = keys('और पर लेकिन and but');

const core = (token) => token.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
const isMobile = (digits) => /^[6-9]\d{9}$/.test(digits);

/** Is a run of this many digits a sensitive number on its own (11 to 18 digits, not a mobile with 0 or 91)? */
function tooLong(digits) {
  if (digits.length < 11 || digits.length > 18) return false;
  if (digits.length === 11 && digits.startsWith('0') && isMobile(digits.slice(1))) return false;
  if (digits.length === 12 && digits.startsWith('91') && isMobile(digits.slice(2))) return false;
  return true;
}

/** { text, found }: the answer with every sensitive number replaced by "•••", and whether any was. */
export function scrubSensitive(text) {
  let found = false;
  const source = String(text ?? '').replace(PAN, (_, before) => {
    found = true;
    return `${before}${SCRUBBED}`;
  });
  const tokens = source.split(/\s+/).filter(Boolean);

  // Runs of number words or digits: [start, end) and their digits
  const runs = [];
  for (let i = 0; i < tokens.length; ) {
    const c = core(tokens[i]).replace(/[-,]/g, '');
    if (c && (/^\d+$/.test(c) || isNumberWord(c))) {
      let j = i + 1;
      while (j < tokens.length && !CLAUSE_END.test(tokens[j - 1])) {
        const n = core(tokens[j]).replace(/[-,]/g, '');
        if (!n || !(/^\d+$/.test(n) || isNumberWord(n))) break;
        j++;
      }
      const digits = String(parseDigitString(tokens.slice(i, j).map(core).join(' ')) ?? '');
      runs.push({ start: i, end: j, digits });
      i = j;
    } else i++;
  }

  const named = (run) => {
    for (let k = run.start - 1, gap = 0; k >= 0 && gap <= BETWEEN; k--, gap++) {
      const key = wordKey(core(tokens[k]));
      if (CLAUSE_END.test(tokens[k]) && k !== run.start - 1) return false;
      if (BREAKS.has(key)) return false;
      if (KEYWORDS.has(key)) return true;
      if (PIN.has(key)) {
        const next = wordKey(core(tokens[k + 1] ?? ''));
        if (PIN_CODE.has(next)) return false;
        const atm = k > 0 && KEYWORDS.has(wordKey(core(tokens[k - 1])));
        return atm || run.digits.length === 4;
      }
    }
    return false;
  };

  const out = [];
  let i = 0;
  for (const run of runs) {
    if (run.digits.length < 4 || !(named(run) || tooLong(run.digits))) continue;
    out.push(...tokens.slice(i, run.start));
    const trail = /[^\p{L}\p{M}\p{N}]+$/u.exec(tokens[run.end - 1])?.[0] ?? '';
    out.push(SCRUBBED + (/^[.…]+$/u.test(trail) ? '' : trail));
    i = run.end;
    found = true;
  }
  out.push(...tokens.slice(i));
  return { text: found ? out.join(' ') : String(text ?? ''), found };
}

/** The answer without the scrubbed numbers, to be understood: "हाँ सही है और मेरा पैन नंबर ••• है" -> "… नंबर है". */
export const withoutScrubbed = (text) => String(text ?? '').split(SCRUBBED).join(' ').replace(/\s+/g, ' ').trim();

/** Every string inside a value (a list, an object such as the listen log) scrubbed. */
export function scrubDeep(value) {
  if (typeof value === 'string') return scrubSensitive(value).text;
  if (Array.isArray(value)) return value.map(scrubDeep);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubDeep(v)]));
  return value;
}
