// Spoken numbers -> values, and values -> words for the printed form and the spoken read-back.
// Pure functions, no browser APIs. Every lookup goes through wordKey() (text.js), so पांच/पाँच,
// हज़ार/हजार etc. need only one spelling here.
//
// Four kinds of input are covered, because Chrome mixes scripts:
//   Hindi in Devanagari (पाँच), English in Latin (five), English in Devanagari (फाइव), Hindi in Latin (paanch).

import { keyTable, wordKey, wordKeys, words } from './text.js';

// ---------------------------------------------------------------------------------------------------------
// Number words 0–99. Hindi numbers are irregular, so this is a full table. Index = value; the first spelling
// on each line is the one we speak back, the rest are variants Chrome or a typist may use.

const HINDI_0_99 = [
  'शून्य सुन्न', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह छः छै', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस अठाईस', 'उनतीस',
  'तीस', 'इकतीस इकत्तीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास पच्चास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन चौव्वन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन अठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ सरसठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी सतासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

/** Canonical Hindi spelling for 0–99, used when speaking numbers back. */
export const HINDI_NUMBER_WORDS = HINDI_0_99.map((line) => line.split(' ')[0]);

const ENGLISH_ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const ENGLISH_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const OTHER_WORDS = {
  // English extras: "oh" in phone numbers, ordinals for dates ("fifteenth March")
  'oh o nil': 0,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fourty: 40,

  // English written in Devanagari (Chrome hi-IN does this for English words)
  'ज़ीरो जीरो': 0, 'वन': 1, 'टू': 2, 'थ्री': 3, 'फोर': 4, 'फाइव फाईव': 5, 'सिक्स': 6, 'सेवन': 7, 'एट एइट': 8,
  'नाइन': 9, 'टेन': 10, 'इलेवन': 11, 'ट्वेल्व': 12, 'थर्टीन': 13, 'फोर्टीन': 14, 'फिफ्टीन': 15, 'सिक्सटीन': 16,
  'सेवनटीन': 17, 'एटीन': 18, 'नाइनटीन': 19, 'ट्वेंटी ट्वेंटि': 20, 'थर्टी': 30, 'फोर्टी': 40, 'फिफ्टी': 50,
  'सिक्सटी': 60, 'सेवंटी सेवेंटी': 70, 'एटी': 80, 'नाइंटी नाइनटी': 90,

  // Hindi in Latin script (en-IN recognition or typing). Common forms only; spellings vary a lot.
  'shunya shoonya sunya': 0, ek: 1, do: 2, 'teen tin': 3, 'char chaar': 4, 'panch paanch paach': 5,
  'chhah chhe chhai chah che': 6, 'saat sat': 7, 'aath ath': 8, nau: 9, 'das dus': 10, 'gyarah gyara': 11,
  'barah bara baarah': 12, 'terah tera': 13, 'chaudah chauda': 14, 'pandrah pandra': 15, 'solah sola': 16,
  'satrah satra': 17, 'atharah athara': 18, 'unnis unees': 19, 'bees bis': 20, 'pachchis pachis': 25,
  'tees tis': 30, 'chalis chaalis': 40, 'pachas pachaas': 50, saath: 60, sattar: 70, 'pachattar pachhattar': 75,
  'assi': 80, nabbe: 90,
};

function buildNumberWords() {
  const entries = {};
  HINDI_0_99.forEach((spellings, value) => (entries[spellings] = value));
  ENGLISH_ONES.forEach((word, value) => (entries[word] = value));
  ENGLISH_TENS.forEach((word, i) => word && (entries[word] = i * 10));
  // keyTable() throws if two different values ever share a key, so collisions can't creep in silently.
  return keyTable({ ...entries, ...OTHER_WORDS });
}

const NUMBER_WORDS = buildNumberWords();

/** Value of one number word (0–99) in any supported script, or undefined. */
export function numberWordValue(word) {
  return NUMBER_WORDS.get(wordKey(word));
}

// ---------------------------------------------------------------------------------------------------------
// Amounts: "पाँच हज़ार" -> 5000, "एक लाख पचास हज़ार" -> 150000, "डेढ़ लाख" -> 150000, "₹5,000" -> 5000.

const SCALES = keyTable({
  'सौ hundred hundreds हंड्रेड sau': 100,
  'हज़ार thousand thousands थाउजेंड थाउज़ेंड थाउसेंड hazaar hazar hajar hajaar': 1000,
  'लाख lakh lakhs lac lacs laakh': 100000,
  'करोड़ crore crores करोर karod karor': 10000000,
});

// Fractions that stand in for a number: "डेढ़ लाख" = 1.5 lakh, "one and a half lakh" = 1.5 lakh.
const FRACTIONS = keyTable({ 'डेढ़ dedh derh dhedh': 1.5, 'ढाई dhai dhaai': 2.5, 'आधा aadha half': 0.5 });

// Modifiers for the next number: "साढ़े तीन" = 3.5, "सवा दो" = 2.25, "पौने दो" = 1.75.
// Straight before a scale they apply to 1: "सवा लाख" = 1.25 lakh.
const MODIFIERS = keyTable({ 'साढ़े sadhe saadhe sade': 0.5, 'सवा sava sawa savaa': 0.25, 'पौने paune pone': -0.25 });

const DIGITS_TOKEN = /^\d+(?:[.,]\d+)*$/;

function digitTokenValue(word) {
  // Indian grouping "1,50,000" -> 150000; a dot is a decimal point ("1.5 लाख").
  return parseFloat(word.replace(/,/g, ''));
}

// A spoken decimal point: "एक पॉइंट दो पांच लाख" is 1.25 lakh, "one point five lakh" 1.5 lakh. The digits after
// the point are said one by one ("दो पांच"), or as one number ("पच्चीस"). The point is never dropped.
const DECIMAL_POINT = new Set(wordKeys('पॉइंट पॉईंट पोइंट प्वाइंट प्वॉइंट पॉइन्ट पाइंट point दशमलव डॉट डोट dot'));

function wholeValue(word) {
  const v = DIGITS_TOKEN.test(word) && !/[.,]/.test(word) ? parseInt(word, 10) : NUMBER_WORDS.get(wordKey(word));
  return Number.isInteger(v) ? v : undefined;
}

/** The words of `text`, with "<number> point <digits>" joined into one decimal token ("1.25"). */
export function joinSpokenDecimals(text) {
  const list = words(text);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const whole = wholeValue(list[i]);
    if (whole === undefined || whole >= 1000 || !DECIMAL_POINT.has(wordKey(list[i + 1] ?? ''))) {
      out.push(list[i]);
      continue;
    }
    let fraction = '';
    let j = i + 2;
    for (; j < list.length; j++) {
      const digit = wholeValue(list[j]);
      if (digit === undefined || digit >= 100) break;
      // "दो पांच" is 2 then 5; "पच्चीस" (or "25") is both digits at once. A two-digit number ends the fraction.
      fraction += String(digit);
      if (digit >= 10) {
        j++;
        break;
      }
    }
    if (!fraction) {
      out.push(list[i]);
      continue;
    }
    out.push(`${whole}.${fraction}`);
    i = j - 1;
  }
  return out;
}

/**
 * Parse a spoken or typed amount. Words that aren't numbers (रुपये, मेरा, only, and…) are ignored.
 * Returns a number (possibly fractional, e.g. "डेढ़" alone = 1.5; the validator decides) or null if the
 * text holds no number at all.
 */
export function parseAmount(text) {
  let total = 0; // completed thousands / lakhs / crores
  let current = 0; // the group being built (below 1000, or a multiple of 100)
  let modifier = null;
  let seen = false;

  for (const word of joinSpokenDecimals(text)) {
    const key = wordKey(word);
    let value = DIGITS_TOKEN.test(word) ? digitTokenValue(word) : (NUMBER_WORDS.get(key) ?? FRACTIONS.get(key));

    if (value !== undefined) {
      if (modifier !== null) {
        value += modifier;
        modifier = null;
      }
      current += value;
      seen = true;
      continue;
    }

    if (MODIFIERS.has(key)) {
      modifier = MODIFIERS.get(key);
      continue;
    }

    const scale = SCALES.get(key);
    if (scale !== undefined) {
      let base = current;
      if (modifier !== null) {
        base += 1 + modifier;
        modifier = null;
      }
      if (base === 0) base = 1; // "हज़ार" alone = 1000
      if (scale === 100) {
        current = base * 100;
      } else {
        total += base * scale;
        current = 0;
      }
      seen = true;
    }
    // Anything else is a filler word.
  }

  if (!seen) return null;
  return Math.round((total + current) * 100) / 100; // clears float noise like 2.25 * 100
}

// ---------------------------------------------------------------------------------------------------------
// Ranges: "डेढ़ से दो लाख" is 1.5 to 2 lakh, not 3.5 lakh. parseAmount adds neighbouring numbers ("एक लाख पचास
// हज़ार" = 150000, and "साठ हज़ार और बीस हज़ार" from two sources = 80000); a range has to be found first.

// Between two numbers: "दो से तीन लाख", "एक या डेढ़ लाख", "one to two lakh". (A hyphen, "दो-तीन", is a word break,
// so it is caught as a pair below.) और / and only count with बीच / between: "दो और तीन लाख के बीच".
const RANGE_WORDS = new Set(wordKeys('से se to या ya or अथवा'));
const BETWEEN_WORDS = new Set(wordKeys('बीच beech bich between'));
const AND_WORDS = new Set(wordKeys('और aur and'));

function numericValue(word) {
  const key = wordKey(word);
  return DIGITS_TOKEN.test(word) ? digitTokenValue(word) : (NUMBER_WORDS.get(key) ?? FRACTIONS.get(key));
}

/**
 * Two numbers side by side with nothing between them are a pair ("दो तीन लाख", "पाँच-छह हज़ार", "डेढ़-दो"), when
 * the second is bigger. English tens + ones ("twenty five") is one number, not a pair.
 */
function isPair(a, b) {
  if (!(b > a)) return false;
  return !(a >= 20 && a % 10 === 0 && b < 10);
}

const lastScale = (list) => list.map((w) => SCALES.get(wordKey(w))).filter(Boolean).at(-1) ?? null;

/**
 * An amount that may be a range: { min, max, range, spoken } or null when there is no number. `range` is true
 * when the person gave two different amounts ("डेढ़ से दो लाख" -> 150000..200000); `spoken` is their own words
 * for it, from the first number to the last. A lone scale is shared: "दो से तीन लाख" is 2 to 3 lakh, "दो लाख से
 * ढाई" is 2 to 2.5 lakh. "लगभग / करीब / तकरीबन X" is X (those are filler words to parseAmount).
 * Anything that isn't exactly one range (no connector, or several) is a single amount, as parseAmount reads it.
 */
export function parseAmountRange(text) {
  const list = joinSpokenDecimals(text);
  const keys = list.map(wordKey);
  const kind = (i) => {
    if (i < 0 || i >= list.length) return null;
    if (numericValue(list[i]) !== undefined) return 'num';
    if (MODIFIERS.has(keys[i])) return 'mod';
    if (SCALES.has(keys[i])) return 'scale';
    return 'other';
  };
  const between = keys.some((k) => BETWEEN_WORDS.has(k));
  const cuts = []; // [end of the left side, start of the right side]
  for (let i = 1; i < list.length; i++) {
    const connector = RANGE_WORDS.has(keys[i]) || (between && AND_WORDS.has(keys[i]));
    if (connector && ['num', 'scale'].includes(kind(i - 1)) && ['num', 'mod'].includes(kind(i + 1))) cuts.push([i, i + 1]);
    else if (kind(i - 1) === 'num' && kind(i) === 'num' && isPair(numericValue(list[i - 1]), numericValue(list[i]))) cuts.push([i, i]);
  }

  const single = () => {
    const value = parseAmount(text);
    return value === null ? null : { min: value, max: value, range: false, spoken: null };
  };
  if (cuts.length !== 1) return single();

  const [end, start] = cuts[0];
  const left = list.slice(0, end);
  const right = list.slice(start);
  let low = parseAmount(left.join(' '));
  let high = parseAmount(right.join(' '));
  if (low === null || high === null) return single();
  const [leftScale, rightScale] = [lastScale(left), lastScale(right)];
  // Only a bare small number borrows the other side's scale: "80000 to 1.2 lakh" stays 80000.
  if (!leftScale && rightScale && low < 1000) low *= rightScale;
  else if (leftScale && !rightScale && high < 1000) high *= leftScale;
  [low, high] = [Math.round(Math.min(low, high) * 100) / 100, Math.round(Math.max(low, high) * 100) / 100];

  const inNumber = list.map((_, i) => kind(i) !== 'other' || cuts[0][0] === i);
  const first = inNumber.indexOf(true);
  const last = inNumber.lastIndexOf(true);
  // A pair is read back as people write it: "दो-तीन लाख".
  const spoken = list.slice(first, last + 1).map((w, i) => (end === start && first + i === end ? `-${w}` : ` ${w}`)).join('').trim();
  return { min: low, max: high, range: low !== high, spoken };
}

/** The last scale word as said ("लाख", "thousand"), or null: a correction borrows it ("पचास हज़ार, मतलब साठ"). */
export function lastScaleWord(text) {
  return words(text).filter((w) => SCALES.has(wordKey(w))).at(-1) ?? null;
}

/**
 * How many separate amounts were said: runs of number words with other words between them. "दो लाख पचास
 * हज़ार" is one; "पेंशन साठ हज़ार और ब्याज बीस हज़ार" is two (parseAmount adds them up).
 */
export function amountRuns(text) {
  let runs = 0;
  let inRun = false;
  for (const word of words(text)) {
    const key = wordKey(word);
    const numeric = numericValue(word) !== undefined || MODIFIERS.has(key) || SCALES.has(key);
    if (numeric && !inRun) runs++;
    inRun = numeric;
  }
  return runs;
}

// ---------------------------------------------------------------------------------------------------------
// Digit strings (mobile, PIN): digits are joined, not added. "अट्ठानवे छिहत्तर" -> "9876",
// "नौ आठ डबल सात" -> "9877", "98765 43210" -> "9876543210".

const REPEATERS = keyTable({ 'double डबल dabal': 2, 'triple ट्रिपल tripal तिहरा': 3 });

/**
 * Parse a spoken or typed digit string. Returns the digits as a string (leading zeros kept) or null if the
 * text holds no digits. "नौ सौ अस्सी" reads as 980, the way people group phone numbers.
 */
export function parseDigitString(text) {
  const chunks = [];
  let repeat = 1;
  let openScale = null; // index of a chunk that just took सौ/हज़ार and can still absorb "अस्सी" etc.
  let openTens = null; // index of a chunk that is a bare tens word ("twenty") and can still take "two"

  for (const word of words(text)) {
    const key = wordKey(word);

    if (DIGITS_TOKEN.test(word)) {
      chunks.push(word.replace(/\D/g, '').repeat(repeat));
      repeat = 1;
      openScale = null;
      openTens = null;
      continue;
    }

    const value = NUMBER_WORDS.get(key);
    if (value !== undefined) {
      if (openScale !== null && repeat === 1) {
        chunks[openScale] = String(Number(chunks[openScale]) + value); // नौ सौ + अस्सी = 980
        openTens = /^[a-z]+$/i.test(word) && value >= 20 && value % 10 === 0 ? openScale : null; // nine hundred eighty one
      } else if (openTens !== null && repeat === 1 && value >= 1 && value <= 9) {
        chunks[openTens] = String(Number(chunks[openTens]) + value); // twenty + two = 22, not 202
        openTens = null;
      } else {
        chunks.push(String(value).repeat(repeat));
        // Only English says 22 in two words; Hindi has one word for every number up to 99.
        const englishTens = /^[a-z]+$/i.test(word) && value >= 20 && value <= 90 && value % 10 === 0;
        openTens = repeat === 1 && englishTens ? chunks.length - 1 : null;
      }
      repeat = 1;
      openScale = null;
      continue;
    }

    if (REPEATERS.has(key)) {
      repeat = REPEATERS.get(key);
      continue;
    }

    const scale = SCALES.get(key);
    if (scale === 100 || scale === 1000) {
      const last = chunks.length ? chunks.pop() : '1';
      chunks.push(String(Number(last) * scale));
      openScale = chunks.length - 1;
      openTens = null;
    }
    // Anything else (मेरा, नंबर, है, mobile, number…) is a filler word.
  }

  return chunks.length ? chunks.join('') : null;
}

/** Is this word part of a spoken number: digits, a number word (0–99), सौ / हज़ार, or डबल / ट्रिपल? */
export function isNumberWord(word) {
  const key = wordKey(word);
  const scale = SCALES.get(key);
  return DIGITS_TOKEN.test(word) || NUMBER_WORDS.has(key) || scale === 100 || scale === 1000 || REPEATERS.has(key);
}

/**
 * "मकान नंबर चार सौ चौदह, गली तीन" -> "मकान नंबर 414, गली 3": each run of number words becomes digits; every
 * other word, and the punctuation after a word, is kept. Numbers already in digits are left exactly as written.
 */
export function numberWordsToDigits(text) {
  const out = [];
  let run = []; // { token, core } number words in a row
  const flush = (tail = '') => {
    if (!run.length) return;
    if (run.every((w) => /^\d+$/.test(w.core))) out.push(...run.map((w) => w.token));
    else out.push((parseDigitString(run.map((w) => w.core).join(' ')) ?? run.map((w) => w.token).join(' ')) + tail);
    run = [];
  };
  for (const token of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
    const [, word, punct] = /^(.*?)([,।॥.?!;:]*)$/u.exec(token);
    const core = word.replace(/,/g, '');
    if (core && isNumberWord(core)) {
      run.push({ token, core });
      if (punct) flush(punct); // "बारह," ends the number
    } else {
      flush();
      out.push(token);
    }
  }
  flush();
  return out.join(' ');
}

// ---------------------------------------------------------------------------------------------------------
// Values -> words. English capitals for the printed form; Hindi words for the spoken read-back, because the
// Hindi TTS voice reads digits unpredictably ("1958", "150000").

function assertWhole(n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`expected a whole number >= 0, got ${n}`);
}

function belowHundredEN(n) {
  return n < 20 ? ENGLISH_ONES[n] : ENGLISH_TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ENGLISH_ONES[n % 10]}` : '');
}

/** Indian system: 150000 -> "one lakh fifty thousand". */
export function numberToWordsEN(n) {
  assertWhole(n);
  if (n === 0) return 'zero';
  const parts = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${numberToWordsEN(crore)} crore`);
  if (lakh) parts.push(`${belowHundredEN(lakh)} lakh`);
  if (thousand) parts.push(`${belowHundredEN(thousand)} thousand`);
  if (hundred) parts.push(`${ENGLISH_ONES[hundred]} hundred`);
  if (rest) parts.push(belowHundredEN(rest));
  return parts.join(' ');
}

/** For the printed slip: 12500 -> "RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY". */
export function amountToWordsEN(n) {
  return `RUPEES ${numberToWordsEN(n).toUpperCase()} ONLY`;
}

/** Indian system in Hindi: 150000 -> "एक लाख पचास हज़ार". */
export function numberToWordsHI(n) {
  assertWhole(n);
  if (n === 0) return HINDI_NUMBER_WORDS[0];
  const W = HINDI_NUMBER_WORDS;
  const parts = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${numberToWordsHI(crore)} करोड़`);
  if (lakh) parts.push(`${W[lakh]} लाख`);
  if (thousand) parts.push(`${W[thousand]} हज़ार`);
  if (hundred) parts.push(`${W[hundred]} सौ`);
  if (rest) parts.push(W[rest]);
  return parts.join(' ');
}

/** Spoken read-back of an amount: 5000 -> "पाँच हज़ार रुपये" / "five thousand rupees". */
export function amountToSpeech(n, lang = 'hi') {
  if (lang === 'en') return `${numberToWordsEN(n)} ${n === 1 ? 'rupee' : 'rupees'}`;
  return `${numberToWordsHI(n)} ${n === 1 ? 'रुपया' : 'रुपये'}`;
}

/** How a digit string is grouped when read back, the way people say it: 98765 43210, 226 001, 1234 5678. */
function digitGroups(digits) {
  const n = digits.length;
  const size = n <= 5 ? n : n === 6 ? 3 : n === 10 ? 5 : 4;
  return digits.match(new RegExp(`.{1,${size || 1}}`, 'g')) || [];
}

/**
 * Digit-by-digit read-back in groups, one sentence per group so the voice pauses between them:
 * "9876543210" -> "नौ आठ सात छह पाँच। चार तीन दो एक शून्य". (Commas would be dropped before speaking.)
 */
export function digitsToSpeech(digits, lang = 'hi') {
  const names = lang === 'en' ? ENGLISH_ONES : HINDI_NUMBER_WORDS;
  return digitGroups(String(digits).replace(/\D/g, ''))
    .map((group) => group.split('').map((d) => names[Number(d)]).join(' '))
    .join(lang === 'en' ? '. ' : '। ');
}

/** Years the way people say them: 1958 -> "उन्नीस सौ अट्ठावन", 2025 -> "दो हज़ार पच्चीस". */
export function yearToWordsHI(year) {
  assertWhole(year);
  if (year >= 1100 && year <= 1999) {
    const rest = year % 100;
    return `${HINDI_NUMBER_WORDS[Math.floor(year / 100)]} सौ${rest ? ` ${HINDI_NUMBER_WORDS[rest]}` : ''}`;
  }
  return numberToWordsHI(year);
}

// ---------------------------------------------------------------------------------------------------------
// Dates: "पंद्रह मार्च उन्नीस सौ अट्ठावन", "15 March 1958", "March 15 1958", "दो अगस्त साठ", "15/03/1958".
// If a date isn't understood, the flow asks for day, month and year separately (parseDay/Month/Year).

const MONTH_NAMES_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const MONTHS = keyTable({
  'जनवरी january jan janvari जनुअरी जैनुअरी': 1,
  'फ़रवरी february feb farvari फेब्रुअरी': 2,
  'मार्च march mar': 3,
  'अप्रैल अप्रेल april apr aprail': 4,
  'मई may': 5, // not मे: that is also "में" (in) once the nasal is folded away
  'जून june jun': 6,
  'जुलाई july jul': 7,
  'अगस्त august aug agast': 8,
  'सितंबर september sept sep sitambar सेप्टेंबर': 9,
  'अक्टूबर अक्तूबर october oct aktubar ऑक्टोबर': 10,
  'नवंबर november nov navambar नोवेंबर': 11,
  'दिसंबर december dec disambar डिसेंबर': 12,
});

// Hindi ordinals people use for the day: "पहली तारीख".
const DAY_ORDINALS = keyTable({ 'पहली पहला pehli pahli': 1, 'दूसरी dusri': 2, 'तीसरी tisri': 3, 'चौथी chauthi': 4 });

const ZERO_AS_OH = new Set(['oh', 'o']);

// Small numbers in order, joining "twenty one" -> 21 and "oh five" -> 5. Digit tokens stay whole.
function numberGroups(tokens) {
  const groups = [];
  let joinNext = null; // 'tens' | 'oh'
  for (const word of tokens) {
    if (DIGITS_TOKEN.test(word)) {
      groups.push(parseInt(word.replace(/\D/g, ''), 10));
      joinNext = null;
      continue;
    }
    const key = wordKey(word);
    const value = NUMBER_WORDS.get(key) ?? DAY_ORDINALS.get(key);
    if (value === undefined) continue; // filler (सन, तारीख, the, of…)
    if (joinNext && value >= 1 && value <= 9) {
      groups[groups.length - 1] = joinNext === 'tens' ? groups[groups.length - 1] + value : value;
      joinNext = null;
      continue;
    }
    groups.push(value);
    if (value >= 20 && value <= 90 && value % 10 === 0) joinNext = 'tens';
    else if (value === 0 && ZERO_AS_OH.has(key)) joinNext = 'oh';
    else joinNext = null;
  }
  return groups;
}

function resolveTwoDigitYear(yy, today) {
  const year = 2000 + yy;
  return year > today.getFullYear() ? 1900 + yy : year;
}

function yearFromTokens(tokens, today) {
  if (tokens.some((w) => SCALES.has(wordKey(w)))) {
    const value = parseAmount(tokens.join(' ')); // "उन्नीस सौ अट्ठावन", "two thousand five"
    return Number.isInteger(value) ? value : null;
  }
  const groups = numberGroups(tokens);
  if (groups.length === 1) {
    const [value] = groups;
    if (value >= 1000) return value;
    if (value < 100) return resolveTwoDigitYear(value, today); // "साठ" -> 1960
    return null;
  }
  // "nineteen fifty eight" / "उन्नीस अट्ठावन" -> 1958
  if (groups.length === 2 && groups[0] >= 11 && groups[0] <= 20 && groups[1] < 100) return groups[0] * 100 + groups[1];
  return null;
}

function isRealDate(day, month, year) {
  if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year)) return false;
  if (year < 1000 || year > 2999 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function result(day, month, year) {
  return isRealDate(day, month, year) ? { day, month, year } : null;
}

function digitsOnlyDate(tokens, today) {
  if (!tokens.length || !tokens.every((w) => DIGITS_TOKEN.test(w))) return null;
  const nums = tokens.map((w) => w.replace(/\D/g, ''));
  if (nums.length === 3) {
    const [d, m, y] = nums.map((n) => parseInt(n, 10));
    return result(d, m, nums[2].length <= 2 ? resolveTwoDigitYear(y, today) : y);
  }
  if (nums.length === 1 && (nums[0].length === 8 || nums[0].length === 6)) {
    const s = nums[0]; // DDMMYYYY or DDMMYY
    const y = parseInt(s.slice(4), 10);
    return result(parseInt(s.slice(0, 2), 10), parseInt(s.slice(2, 4), 10), s.length === 6 ? resolveTwoDigitYear(y, today) : y);
  }
  return null;
}

/** Parse a spoken or typed date. Returns { day, month, year } or null. */
export function parseDate(text, { today = new Date() } = {}) {
  const tokens = words(text);
  const monthAt = tokens.findIndex((w) => MONTHS.has(wordKey(w)));
  if (monthAt === -1) return digitsOnlyDate(tokens, today);

  const month = MONTHS.get(wordKey(tokens[monthAt]));
  const before = tokens.slice(0, monthAt);
  const after = tokens.slice(monthAt + 1);

  const dayBefore = numberGroups(before);
  if (dayBefore.length === 1) return result(dayBefore[0], month, yearFromTokens(after, today)); // 15 March 1958
  if (dayBefore.length > 1) return null;

  // Month first: "March 15 1958" / "March twenty first nineteen sixty".
  const numberAt = after.findIndex((w) => DIGITS_TOKEN.test(w) || numberGroups([w]).length);
  if (numberAt === -1) return null;
  let dayEnd = numberAt + 1;
  const first = numberGroups([after[numberAt]])[0];
  if (first >= 20 && first <= 30 && first % 10 === 0 && after[dayEnd] && numberGroups(after.slice(numberAt, dayEnd + 1)).length === 1) {
    dayEnd += 1; // "twenty first"
  }
  const day = numberGroups(after.slice(numberAt, dayEnd))[0];
  return result(day, month, yearFromTokens(after.slice(dayEnd), today));
}

/** For the separate-questions fallback: "पंद्रह" -> 15. */
export function parseDay(text) {
  const groups = numberGroups(words(text));
  return groups.length === 1 && groups[0] >= 1 && groups[0] <= 31 ? groups[0] : null;
}

/** "मार्च" -> 3. A bare month number (1–12) also counts. */
export function parseMonth(text) {
  const tokens = words(text);
  const named = tokens.find((w) => MONTHS.has(wordKey(w)));
  if (named) return MONTHS.get(wordKey(named));
  const groups = numberGroups(tokens);
  return groups.length === 1 && groups[0] >= 1 && groups[0] <= 12 ? groups[0] : null;
}

/** "उन्नीस सौ अट्ठावन" -> 1958, "साठ" -> 1960. */
export function parseYear(text, { today = new Date() } = {}) {
  return yearFromTokens(words(text), today);
}

/** For the printed form: "15/03/1958". */
export function formatDate({ day, month, year }) {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

/** Spoken read-back: "पंद्रह मार्च उन्नीस सौ अट्ठावन" / "15 March 1958". */
export function dateToSpeech({ day, month, year }, lang = 'hi') {
  if (lang === 'en') return `${day} ${MONTH_NAMES_EN[month - 1]} ${year}`;
  return `${HINDI_NUMBER_WORDS[day]} ${MONTH_NAMES_HI[month - 1]} ${yearToWordsHI(year)}`;
}

/** Today's date as { day, month, year } in local time. */
export function todayParts(now = new Date()) {
  return { day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() };
}

/** Completed years between a date and today. */
export function ageOn(date, today = new Date()) {
  const t = todayParts(today);
  let age = t.year - date.year;
  if (t.month < date.month || (t.month === date.month && t.day < date.day)) age -= 1;
  return age;
}
