// Addresses the way people say them, split into parts (slots). Pure and rule-based: no API, no keys.
//
// Real test (29 Nov): "गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है" was
// saved word for word. It means: house number 414, no gali, village Baleva. So:
//   1. number words become digits ("चार सौ चौदह" -> 414, "दो दो छह शून्य शून्य एक" -> 226001);
//   2. keywords (घर / मकान / house, गली / मोहल्ला / वार्ड, गाँव / शहर / village, ज़िला / district, पिन) split the answer
//      into clauses, in any order; each clause gives its slot a value;
//   3. "नहीं" in a slot's own clause means that slot is explicitly empty ("गली नहीं है");
//   4. fillers (हमारा, है, में, एंड, साथ में, रहते हैं…) are never kept;
//   5. a name can come after its keyword ("गाँव बलेवा") or before it ("बलेवा गाँव");
//   6. whatever is left belongs to the question being asked, or to the next empty part.
// Chrome usually returns no punctuation, so clauses come from the keywords, not from commas.

import { words, wordKey } from './text.js';
import { isNumberWord, parseDigitString, digitsToSpeech } from './numbers.js';
import { toBlockCapitals } from './translit.js';

export const SLOT_ORDER = ['house', 'gali', 'village', 'district', 'pin'];

const keyed = (entries) => {
  const map = new Map();
  for (const [spellings, value] of entries) for (const word of spellings.split(/\s+/)) map.set(wordKey(word), value);
  return map;
};
const keySet = (spellings) => new Set(spellings.split(/\s+/).map(wordKey));

// One word each (wordKey folds गांव/गाँव, जिला/ज़िला). Not keywords on purpose: नगर, रोड, मार्ग, कॉलोनी are part
// of names ("शिवाजी नगर", "स्टेशन रोड").
const KEYWORDS = keyed([
  ['घर मकान हाउस house makan ghar', { slot: 'house', kind: 'house' }],
  ['गली gali galli', { slot: 'gali', kind: 'gali' }],
  ['लेन lane', { slot: 'gali', kind: 'lane' }],
  ['स्ट्रीट street', { slot: 'gali', kind: 'street' }],
  ['मोहल्ला मुहल्ला mohalla muhalla', { slot: 'gali', kind: 'mohalla' }],
  ['वार्ड ward', { slot: 'gali', kind: 'ward' }],
  ['गांव गाँव गाव ग्राम village gaon gaanv gram', { slot: 'village', kind: 'village' }],
  ['कस्बा कस्बे town', { slot: 'village', kind: 'town' }],
  ['शहर city shahar', { slot: 'village', kind: 'city' }],
  ['जिला ज़िला जिले ज़िले जिल्ला district zila jila jilla', { slot: 'district', kind: 'district' }],
  ['पिन पिनकोड pin pincode', { slot: 'pin', kind: 'pin' }],
]);

// Words between a keyword and its value: "घर नंबर 414", "पिन कोड 226001", "house no 22".
const MARKERS = keySet('नंबर नम्बर नं न no number num कोड code');
const NEGATIONS = keySet('नहीं नही नहि ना no none nahi nahin nai not');
const FILLERS = keySet(
  'हमारा हमारी हमारे मेरा मेरी मेरे अपना अपनी अपने हम मैं हमलोग है हैं था थी थे हूं हूँ हो में का की के और एंड and साथ ' +
    'जी तो वो वह वहां वहाँ यहां यहाँ पता नाम रहते रहता रहती रहे से पर भी जो कि ये यह इस उस कोई वाला वाली वाले ' +
    'the is in my our of at live lives living name address there',
);
// "12 ए" = 12A: the letter's name, not its sound.
const LETTER_SUFFIX = keyed([['ए a', 'A'], ['बी b', 'B'], ['सी c', 'C'], ['डी d', 'D'], ['ई e', 'E']]);

const isDigits = (token) => /^\d+$/.test(token.raw);

/** Words of the answer as { raw, key }, with spoken numbers turned into digits. */
function tokenize(text) {
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    // Digits alone stay as they are ("226 001" is not joined); a run with number words becomes one number.
    if (run.every((w) => /^\d+$/.test(w))) run.forEach((w) => out.push({ raw: w, key: w }));
    else {
      const digits = parseDigitString(run.join(' '));
      if (digits) out.push({ raw: digits, key: digits });
    }
    run = [];
  };
  for (const word of words(text)) {
    const raw = word.replace(/,/g, '');
    if (isNumberWord(raw)) {
      run.push(raw);
      continue;
    }
    flush();
    out.push({ raw, key: wordKey(raw) });
  }
  flush();
  return out;
}

/** Drop the markers after a keyword: "नंबर", "no", "कोड". न and no only count when a number follows. */
function dropMarkers(body) {
  let i = 0;
  while (i < body.length && MARKERS.has(body[i].key)) {
    const ambiguous = body[i].key === 'न' || body[i].key === 'no';
    if (ambiguous && !(body[i + 1] && isDigits(body[i + 1]))) break;
    i++;
  }
  return body.slice(i);
}

const meaningful = (tokens) => tokens.filter((t) => !FILLERS.has(t.key) && !NEGATIONS.has(t.key) && !MARKERS.has(t.key));
const hasNegation = (tokens) =>
  tokens.some((t, i) => NEGATIONS.has(t.key) && !((t.key === 'no' || t.key === 'न') && tokens[i + 1] && isDigits(tokens[i + 1])));

/** A number at the start of a clause, with a letter after it (12 ए -> 12A). */
function numberAtStart(tokens) {
  if (!tokens[0] || !isDigits(tokens[0])) return null;
  const suffix = (tokens[1] && LETTER_SUFFIX.get(tokens[1].key)) || '';
  return { number: tokens[0].raw + suffix, used: suffix ? 2 : 1 };
}

const NAMED = new Set(['village', 'district']);

/**
 * extractAddress(text, { current }) -> { slots, none }
 *   slots  { house?, gali?, village?, district?, pin? }, each { kind, number } or { kind, words: [raw…] }
 *   none   slots said to be empty ("गली नहीं है"), never printed
 * `current` is the slot being asked about; words with no keyword go there.
 */
export function extractAddress(text, { current = null } = {}) {
  const tokens = tokenize(text);
  const hits = tokens.map((t, i) => (KEYWORDS.has(t.key) ? { i, ...KEYWORDS.get(t.key) } : null)).filter(Boolean);
  const segments = [
    { slot: null, body: tokens.slice(0, hits.length ? hits[0].i : tokens.length) },
    ...hits.map((h, n) => ({ slot: h.slot, kind: h.kind, body: tokens.slice(h.i + 1, n + 1 < hits.length ? hits[n + 1].i : tokens.length) })),
  ];

  const slots = {};
  const none = new Set();
  const set = (slot, value) => {
    slots[slot] = value;
    none.delete(slot);
  };
  let pending = []; // words not yet given to a slot, waiting for a "NAME गाँव" after them
  const leftover = [];
  let prefixNegated = false;

  segments.forEach((seg, n) => {
    const negated = hasNegation(seg.body);
    const body = dropMarkers(seg.body);
    const said = meaningful(body);
    if (seg.slot === null) {
      if (negated && !said.length) prefixNegated = true;
      pending = said;
      return;
    }

    let value = null;
    let after = said;
    if (seg.slot === 'house' || seg.slot === 'gali') {
      const num = numberAtStart(said);
      if (num) {
        value = { kind: seg.kind, number: num.number };
        after = said.slice(num.used);
      } else if (seg.slot === 'gali' && said.length) {
        value = { kind: seg.kind, words: said.map((t) => t.raw) };
        after = [];
      }
    } else if (seg.slot === 'pin') {
      const i = said.findIndex((t) => /^\d{6}$/.test(t.raw));
      if (i >= 0) {
        value = { kind: 'pin', number: said[i].raw };
        after = said.filter((_, j) => j !== i);
      }
    } else {
      // village / district: "गाँव बलेवा" or "बलेवा गाँव". If the next keyword is a name-keyword with nothing after
      // it ("बलेवा गाँव सीतापुर ज़िला"), the words after this one are its name, and this one's name came before.
      const next = segments[n + 1];
      const nextNeedsBefore = next && NAMED.has(next.slot) && !meaningful(dropMarkers(next.body)).length;
      if (said.length && !(nextNeedsBefore && pending.some((t) => !isDigits(t)))) {
        value = { kind: seg.kind, words: said.map((t) => t.raw) };
        after = [];
      } else if (pending.some((t) => !isDigits(t))) {
        // The name is the words right before the keyword, after any number ("414 बलेवा गाँव").
        const lastNumber = pending.map(isDigits).lastIndexOf(true);
        value = { kind: seg.kind, words: pending.slice(lastNumber + 1).map((t) => t.raw) };
        leftover.push(...pending.slice(0, lastNumber + 1));
        pending = [];
      }
    }

    if (value) set(seg.slot, value);
    else if (negated && !slots[seg.slot]) none.add(seg.slot);
    leftover.push(...pending);
    pending = after;
  });
  leftover.push(...pending);

  // A six-digit number anywhere is the PIN code.
  let rest = leftover;
  if (!slots.pin) {
    const i = rest.findIndex((t) => /^\d{6}$/.test(t.raw));
    if (i >= 0) {
      set('pin', { kind: 'pin', number: rest[i].raw });
      rest = rest.filter((_, j) => j !== i);
    }
  }

  // "नहीं है" with no keyword answers the question being asked.
  if (prefixNegated && current && !slots[current]) none.add(current);

  // Words with no keyword: the question being asked, else the next empty part after the last one filled.
  if (rest.length && current && current !== 'pin' && !slots[current] && !none.has(current)) {
    if (current === 'house') {
      // A house number needs a number; other words go on to the next part ("414 बलेवा" -> 414, village BALEVA).
      const start = rest.findIndex(isDigits);
      if (start >= 0) {
        const num = numberAtStart(rest.slice(start));
        set('house', { kind: null, number: num.number });
        rest = [...rest.slice(0, start), ...rest.slice(start + num.used)];
      }
    } else {
      const num = current === 'gali' && rest.length === 1 ? numberAtStart(rest) : null;
      set(current, num ? { kind: null, number: num.number } : { kind: null, words: rest.map((t) => t.raw) });
      rest = [];
    }
  }
  if (rest.length) {
    const lastFilled = Math.max(-1, ...Object.keys(slots).filter((s) => s !== 'pin').map((s) => SLOT_ORDER.indexOf(s)));
    const target = SLOT_ORDER.slice(lastFilled + 1).find((s) => s !== 'pin' && s !== 'house' && !slots[s] && !none.has(s));
    if (target) set(target, { kind: null, words: rest.map((t) => t.raw) });
  }

  return { slots, none };
}

// ---------------------------------------------------------------------------------------------------------
// How each part is shown, printed and read back. Printed parts are BLOCK CAPITALS and digits only.

const KINDS = {
  gali: { print: 'GALI', hi: 'गली', en: 'lane' },
  lane: { print: 'LANE', hi: 'लेन', en: 'lane' },
  street: { print: 'STREET', hi: 'स्ट्रीट', en: 'street' },
  mohalla: { print: 'MOHALLA', hi: 'मोहल्ला', en: 'mohalla' },
  ward: { print: 'WARD', hi: 'वार्ड', en: 'ward' },
};

const capsOf = (raw) =>
  toBlockCapitals(raw)
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const titleCase = (caps) => caps.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());

/**
 * One slot's value for the form: { value, display, part, speech: { hi, en } }.
 *   display  what the screen shows under the question's label
 *   part     what goes into the printed address line ("HOUSE NO 414", "VILLAGE BALEVA")
 */
export function formatPart(slot, value) {
  if (value.number !== undefined) {
    const v = value.number;
    if (slot === 'house') {
      return { value: v, display: v, part: `HOUSE NO ${v}`, speech: { hi: `मकान नंबर ${v}`, en: `house number ${v}` } };
    }
    if (slot === 'pin') {
      return { value: v, display: v, part: v, speech: { hi: `पिन कोड ${digitsToSpeech(v)}`, en: `PIN code ${digitsToSpeech(v, 'en')}` } };
    }
    const k = KINDS[value.kind] || KINDS.gali;
    const part = `${k.print} NO ${v}`;
    return { value: part, display: part, part, speech: { hi: `${k.hi} नंबर ${v}`, en: `${k.en} number ${v}` } };
  }

  const spoken = value.words.join(' ');
  const caps = capsOf(spoken);
  if (slot === 'gali') {
    const k = value.kind ? KINDS[value.kind] : null;
    const part = k ? `${k.print} ${caps}` : caps;
    return { value: part, display: part, part, speech: { hi: k ? `${k.hi} ${spoken}` : spoken, en: k ? `${k.en} ${titleCase(caps)}` : titleCase(caps) } };
  }
  if (slot === 'district') {
    return { value: caps, display: caps, part: `DISTRICT ${caps}`, speech: { hi: `ज़िला ${spoken}`, en: `district ${titleCase(caps)}` } };
  }
  if (slot === 'village' && value.kind === 'village') {
    return { value: caps, display: caps, part: `VILLAGE ${caps}`, speech: { hi: `गाँव ${spoken}`, en: `village ${titleCase(caps)}` } };
  }
  // house without a number (rare), village/town/city said without "गाँव"
  return { value: caps, display: caps, part: slot === 'house' ? `HOUSE ${caps}` : caps, speech: { hi: spoken, en: titleCase(caps) } };
}
