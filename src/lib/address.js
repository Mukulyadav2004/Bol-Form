// Addresses the way people say them, split into parts (slots). Pure and rule-based: no API, no keys.
//
// Real test (29 Nov): "गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है" was
// saved word for word. It means: house number 414, no gali, village Balewa. So:
//   1. number words become digits ("चार सौ चौदह" -> 414, "दो दो छह शून्य शून्य एक" -> 226001);
//   2. keywords (घर / मकान / house, गली / मोहल्ला / वार्ड, गाँव / शहर / village, ज़िला / district, पिन) split the answer
//      into clauses, in any order; each clause gives its slot a value;
//   3. "नहीं" in a slot's own clause means that slot is explicitly empty ("गली नहीं है");
//   4. fillers (हमारा, है, में, एंड, साथ में, रहते हैं…) are never kept;
//   5. a name can come after its keyword ("गाँव बलेवा") or before it ("बलेवा गाँव");
//   6. whatever is left belongs to the question being asked, or to the next empty part;
//   7. (Re-KYC) a state is recognised by its name ("उत्तर प्रदेश", "UP"), and a landmark by "के पास / सामने /
//      पीछे" after it or "near / opposite" before it ("राम मंदिर के पास" -> NEAR RAM MANDIR).
// Chrome usually returns no punctuation, so clauses come from the keywords, not from commas.

import { words, wordKey } from './text.js';
import { numberWordsToDigits, digitsToSpeech } from './numbers.js';
import { toBlockCapitals } from './translit.js';

export const SLOT_ORDER = ['house', 'gali', 'landmark', 'village', 'district', 'state', 'pin'];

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
  ['राज्य स्टेट state rajya', { slot: 'state', kind: 'state' }],
  // A landmark: Hindi puts the place first ("मंदिर के पास"), English after ("near the temple").
  ['पास नज़दीक नजदीक', { slot: 'landmark', kind: 'near', before: true }],
  ['सामने', { slot: 'landmark', kind: 'opposite', before: true }],
  ['पीछे', { slot: 'landmark', kind: 'behind', before: true }],
  ['near', { slot: 'landmark', kind: 'near' }],
  ['opposite', { slot: 'landmark', kind: 'opposite' }],
  ['behind', { slot: 'landmark', kind: 'behind' }],
  ['landmark लैंडमार्क', { slot: 'landmark', kind: null }],
]);

// States and union territories, recognised by name anywhere in an answer (several words for some). Delhi is
// left out unless the state is being asked: it is just as often the city.
const STATES = [
  ['उत्तर प्रदेश|यूपी|uttar pradesh|up|u p', 'UTTAR PRADESH', 'उत्तर प्रदेश'],
  ['मध्य प्रदेश|एमपी|madhya pradesh|mp|m p', 'MADHYA PRADESH', 'मध्य प्रदेश'],
  ['बिहार|bihar', 'BIHAR', 'बिहार'],
  ['राजस्थान|rajasthan', 'RAJASTHAN', 'राजस्थान'],
  ['महाराष्ट्र|maharashtra', 'MAHARASHTRA', 'महाराष्ट्र'],
  ['गुजरात|gujarat', 'GUJARAT', 'गुजरात'],
  ['पंजाब|punjab', 'PUNJAB', 'पंजाब'],
  ['हरियाणा|haryana', 'HARYANA', 'हरियाणा'],
  ['उत्तराखंड|उत्तराखण्ड|uttarakhand', 'UTTARAKHAND', 'उत्तराखंड'],
  ['हिमाचल प्रदेश|हिमाचल|himachal pradesh|himachal', 'HIMACHAL PRADESH', 'हिमाचल प्रदेश'],
  ['झारखंड|झारखण्ड|jharkhand', 'JHARKHAND', 'झारखंड'],
  ['छत्तीसगढ़|chhattisgarh', 'CHHATTISGARH', 'छत्तीसगढ़'],
  ['ओडिशा|उड़ीसा|odisha|orissa', 'ODISHA', 'ओडिशा'],
  ['पश्चिम बंगाल|बंगाल|west bengal|bengal', 'WEST BENGAL', 'पश्चिम बंगाल'],
  ['असम|assam', 'ASSAM', 'असम'],
  ['कर्नाटक|karnataka', 'KARNATAKA', 'कर्नाटक'],
  ['केरल|kerala', 'KERALA', 'केरल'],
  ['तमिलनाडु|तमिल नाडु|tamil nadu|tamilnadu', 'TAMIL NADU', 'तमिलनाडु'],
  ['आंध्र प्रदेश|आंध्र|andhra pradesh|andhra', 'ANDHRA PRADESH', 'आंध्र प्रदेश'],
  ['तेलंगाना|telangana', 'TELANGANA', 'तेलंगाना'],
  ['गोवा|goa', 'GOA', 'गोवा'],
  ['जम्मू कश्मीर|जम्मू और कश्मीर|jammu kashmir|jammu and kashmir', 'JAMMU AND KASHMIR', 'जम्मू और कश्मीर'],
  ['त्रिपुरा|tripura', 'TRIPURA', 'त्रिपुरा'],
  ['मणिपुर|manipur', 'MANIPUR', 'मणिपुर'],
  ['मेघालय|meghalaya', 'MEGHALAYA', 'मेघालय'],
  ['नागालैंड|nagaland', 'NAGALAND', 'नागालैंड'],
  ['मिज़ोरम|मिजोरम|mizoram', 'MIZORAM', 'मिज़ोरम'],
  ['सिक्किम|sikkim', 'SIKKIM', 'सिक्किम'],
  ['अरुणाचल प्रदेश|अरुणाचल|arunachal pradesh|arunachal', 'ARUNACHAL PRADESH', 'अरुणाचल प्रदेश'],
  ['चंडीगढ़|chandigarh', 'CHANDIGARH', 'चंडीगढ़'],
  ['पुडुचेरी|puducherry|pondicherry', 'PUDUCHERRY', 'पुडुचेरी'],
  ['लद्दाख|ladakh', 'LADAKH', 'लद्दाख'],
].map(([spellings, print, hi]) => ({ phrases: spellings.split('|').map((p) => p.split(' ').map(wordKey)), print, hi }));
const DELHI = { phrases: [['दिल्ली'], ['delhi'], ['नई', 'दिल्ली'], ['new', 'delhi']].map((p) => p.map(wordKey)), print: 'DELHI', hi: 'दिल्ली' };

// The state a PIN code belongs to, from its first two digits (India Post's postal circles). Only prefixes that
// belong to exactly one state are listed: 16 (Punjab / Chandigarh), 19 (J&K / Ladakh), 24 and 26 (UP /
// Uttarakhand), 39 (Gujarat / Daman), 40 (Maharashtra / Goa), 60 (Tamil Nadu / Puducherry), 67, 68, 73, 74,
// 79 and 81 are shared, so for them the state is still asked.
const PIN_STATES = {
  11: 'DELHI', 12: 'HARYANA', 13: 'HARYANA', 14: 'PUNJAB', 15: 'PUNJAB', 17: 'HIMACHAL PRADESH', 18: 'JAMMU AND KASHMIR',
  20: 'UTTAR PRADESH', 21: 'UTTAR PRADESH', 22: 'UTTAR PRADESH', 23: 'UTTAR PRADESH', 25: 'UTTAR PRADESH',
  27: 'UTTAR PRADESH', 28: 'UTTAR PRADESH', 30: 'RAJASTHAN', 31: 'RAJASTHAN', 32: 'RAJASTHAN', 33: 'RAJASTHAN',
  34: 'RAJASTHAN', 36: 'GUJARAT', 37: 'GUJARAT', 38: 'GUJARAT', 41: 'MAHARASHTRA', 42: 'MAHARASHTRA', 43: 'MAHARASHTRA',
  44: 'MAHARASHTRA', 45: 'MADHYA PRADESH', 46: 'MADHYA PRADESH', 47: 'MADHYA PRADESH', 48: 'MADHYA PRADESH',
  49: 'CHHATTISGARH', 50: 'TELANGANA', 51: 'ANDHRA PRADESH', 52: 'ANDHRA PRADESH', 53: 'ANDHRA PRADESH',
  56: 'KARNATAKA', 57: 'KARNATAKA', 58: 'KARNATAKA', 59: 'KARNATAKA', 61: 'TAMIL NADU', 62: 'TAMIL NADU',
  63: 'TAMIL NADU', 64: 'TAMIL NADU', 69: 'KERALA', 70: 'WEST BENGAL', 71: 'WEST BENGAL', 72: 'WEST BENGAL',
  75: 'ODISHA', 76: 'ODISHA', 77: 'ODISHA', 78: 'ASSAM', 80: 'BIHAR', 82: 'JHARKHAND', 83: 'JHARKHAND', 84: 'BIHAR',
  85: 'BIHAR',
};

/** { print, hi } of the state a six-digit PIN code is in, or null when its prefix is shared or unknown. */
export function stateOfPin(pin) {
  const digits = String(pin ?? '').replace(/\D/g, '');
  if (digits.length !== 6) return null;
  const print = PIN_STATES[digits.slice(0, 2)];
  const state = print && (STATES.find((st) => st.print === print) || (print === 'DELHI' ? DELHI : null));
  return state ? { print: state.print, hi: state.hi } : null;
}

/** Find a state's name in the words; returns { state, start, length } for the longest match, or null. */
function findState(tokens, withDelhi) {
  let best = null;
  for (const state of withDelhi ? [...STATES, DELHI] : STATES) {
    for (const phrase of state.phrases) {
      for (let i = 0; i + phrase.length <= tokens.length; i++) {
        if (phrase.every((k, j) => tokens[i + j].key === k) && (!best || phrase.length > best.length)) {
          best = { state, start: i, length: phrase.length };
        }
      }
    }
  }
  return best;
}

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
  return words(numberWordsToDigits(text)).map((raw) => ({ raw, key: wordKey(raw) }));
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

const NAMED = new Set(['village', 'district', 'state']);

/**
 * extractAddress(text, { current }) -> { slots, none }
 *   slots  { house?, gali?, village?, district?, pin? }, each { kind, number } or { kind, words: [raw…] }
 *   none   slots said to be empty ("गली नहीं है"), never printed
 * `current` is the slot being asked about; words with no keyword go there.
 */
export function extractAddress(text, { current = null } = {}) {
  let tokens = tokenize(text);
  // A state's name, anywhere: taken out first, so "उत्तर प्रदेश" never becomes part of a village's name.
  let stateFound = null;
  const named = findState(tokens, current === 'state');
  if (named) {
    stateFound = { kind: 'state', print: named.state.print, words: [named.state.hi] };
    tokens = [...tokens.slice(0, named.start), ...tokens.slice(named.start + named.length)];
  }
  const hits = tokens.map((t, i) => (KEYWORDS.has(t.key) ? { i, ...KEYWORDS.get(t.key) } : null)).filter(Boolean);
  const segments = [
    { slot: null, body: tokens.slice(0, hits.length ? hits[0].i : tokens.length) },
    ...hits.map((h, n) => ({ slot: h.slot, kind: h.kind, before: h.before, body: tokens.slice(h.i + 1, n + 1 < hits.length ? hits[n + 1].i : tokens.length) })),
  ];

  const slots = {};
  const none = new Set();
  const set = (slot, value) => {
    // "गांव बलेवा … शहर गुरुग्राम": a village and a town/city are both kept; the village stays in 'village'.
    if (slot === 'village' && slots.village && value.kind && slots.village.kind && value.kind !== slots.village.kind) {
      if (value.kind === 'village') [slots.city, value] = [slots.village, value];
      else {
        slots.city = value;
        return;
      }
    }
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
    } else if (seg.slot === 'landmark' && seg.before) {
      // "राम मंदिर के पास": the place is the words right before the keyword.
      if (pending.some((t) => !isDigits(t))) {
        const lastNumber = pending.map(isDigits).lastIndexOf(true);
        value = { kind: seg.kind, words: pending.slice(lastNumber + 1).map((t) => t.raw) };
        leftover.push(...pending.slice(0, lastNumber + 1));
        pending = [];
      }
    } else if (seg.slot === 'landmark') {
      if (said.length) {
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
      if (said.length && next && next.before && said.length > 1) {
        // "गांव बलेवा राम मंदिर के पास": the first word is the village, the rest the landmark's place.
        value = { kind: seg.kind, words: [said[0].raw] };
        after = said.slice(1);
      } else if (said.length && !(nextNeedsBefore && pending.some((t) => !isDigits(t)))) {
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
      // A house number needs a number; other words go on to the next part ("414 बलेवा" -> 414, village BALEWA).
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
    // Landmark and state come only from their own keyword or question; house needs a number.
    const target = SLOT_ORDER.slice(lastFilled + 1).find((s) => ['gali', 'village', 'district'].includes(s) && !slots[s] && !none.has(s));
    if (target) set(target, { kind: null, words: rest.map((t) => t.raw) });
  }

  // Set last, so the words left over above are placed as if the state had not been said.
  if (stateFound && !slots.state) set('state', stateFound);
  return { slots, none };
}

/**
 * A form with one "City / Town / Village" box (Re-KYC) has no field for a separate city or district: they are
 * kept with the village ("गांव बलेवा, शहर गुरुग्राम" -> BALEWA, GURUGRAM) instead of being dropped.
 * `has(slot)` says whether the form has a field for that slot.
 */
export function foldPlaces(slots, has) {
  if (!slots.village) return slots;
  const extra = ['city', 'district'].filter((slot) => slots[slot]?.kind && slots[slot].words && !has(slot));
  if (!extra.length) return slots;
  const out = { ...slots, village: { ...slots.village, extra: extra.map((slot) => ({ slot, ...slots[slot] })) } };
  for (const slot of extra) delete out[slot];
  return out;
}

/**
 * The place a free-text "place" answer names: "मेरा गांव बलेवा है" -> BALEWA. Lead-in words and fillers are dropped
 * by the address reader; a city or district said with it is kept after it. Null when no place name is heard.
 */
const FILLING_WORDS = keySet('भर भरना भरने भरते भरती भरा भरी रहे रहा रही रहें फॉर्म फ़ॉर्म फार्म form fill filling यहाँ यहां यहीं');

export function placeName(text) {
  const kept = words(text).filter((w) => !FILLING_WORDS.has(wordKey(w))).join(' ');
  const { slots } = extractAddress(kept, { current: 'village' });
  const folded = foldPlaces(slots, () => false);
  return folded.village?.words ? formatPart('village', { ...folded.village, kind: null }) : null;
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

const LANDMARK_KINDS = {
  near: { print: 'NEAR', hi: 'के पास', en: 'near' },
  opposite: { print: 'OPPOSITE', hi: 'के सामने', en: 'opposite' },
  behind: { print: 'BEHIND', hi: 'के पीछे', en: 'behind' },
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
 *   part     what goes into the printed address line ("HOUSE NO 414", "VILLAGE BALEWA")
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
  if (slot === 'state') {
    const print = value.print || caps; // a recognised state prints its standard name
    return { value: print, display: print, part: print, speech: { hi: value.print ? value.words[0] : spoken, en: titleCase(print) } };
  }
  if (slot === 'landmark') {
    const k = LANDMARK_KINDS[value.kind];
    const part = k ? `${k.print} ${caps}` : caps;
    return { value: part, display: part, part, speech: { hi: k ? `${spoken} ${k.hi}` : spoken, en: k ? `${k.en} ${titleCase(caps)}` : titleCase(caps) } };
  }
  if (slot === 'village' && value.extra) {
    // A village with its town/city or district (foldPlaces): BALEWA, GURUGRAM.
    const others = value.extra.map((e) => ({ caps: capsOf(e.words.join(' ')), spoken: e.words.join(' '), slot: e.slot, kind: e.kind }));
    const all = [caps, ...others.map((o) => o.caps)].join(', ');
    const said = (hiWord, enWord, w, c) => ({ hi: hiWord ? `${hiWord} ${w}` : w, en: enWord ? `${enWord} ${titleCase(c)}` : titleCase(c) });
    const parts = [
      said(value.kind === 'village' ? 'गाँव' : null, value.kind === 'village' ? 'village' : null, spoken, caps),
      ...others.map((o) => (o.slot === 'district' ? said('ज़िला', 'district', o.spoken, o.caps) : said('शहर', 'city', o.spoken, o.caps))),
    ];
    return { value: all, display: all, part: all, speech: { hi: parts.map((p) => p.hi).join(', '), en: parts.map((p) => p.en).join(', ') } };
  }
  if (slot === 'village' && value.kind === 'village') {
    return { value: caps, display: caps, part: `VILLAGE ${caps}`, speech: { hi: `गाँव ${spoken}`, en: `village ${titleCase(caps)}` } };
  }
  // house without a number (rare), village/town/city said without "गाँव"
  return { value: caps, display: caps, part: slot === 'house' ? `HOUSE ${caps}` : caps, speech: { hi: spoken, en: titleCase(caps) } };
}
