// Field validators: turn what was heard (or typed) into a clean value, or an error we can explain out loud.
// Pure functions, no browser APIs. Never uses recognition `confidence` (PROJECT_CONTEXT T3): an answer is
// accepted because it validates and the user confirms the read-back, nothing else.
//
// Success: { ok: true, value, display, speech: { hi, en } | null }
//   value   what the form stores (digits string, number, {day,month,year}, BLOCK CAPS, choice id, months)
//   display what the screen and the printed form show
//   speech  the read-back phrase in each language (null = don't read it aloud, e.g. account numbers)
// Failure: { ok: false, error: { code, ...details } }. explainError() turns it into one short sentence.

import { toBlockCapitals } from './translit.js';
import { matchChoice, scoreOptions, yesNoIntent, classifyYesNo, changeAnswer, negatedOptions } from './commands.js';
import { extractAddress, formatPart, foldPlaces, placeName, SLOT_ORDER } from './address.js';
import { wordKey, wordKeys, words } from './text.js';
import {
  parseAmount, parseAmountRange, amountRuns, parseDigitString, parseDate, ageOn, formatDate, dateToSpeech, amountToSpeech, digitsToSpeech,
  numberToWordsHI, numberToWordsEN, numberWordsToDigits, isNumberWord,
} from './numbers.js';
import { cleanFreeText, numberCorrection } from './cleanup.js';

const DEVANAGARI = /[ऀ-ॿ]/;

const fail = (code, details = {}) => ({ ok: false, error: { code, ...details } });

/** Indian digit grouping: 150000 -> "1,50,000". */
export function formatIndian(n) {
  const s = String(Math.trunc(n));
  if (s.length <= 3) return s;
  return `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${s.slice(-3)}`;
}

function titleCase(caps) {
  return caps.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());
}

// Fillers, lead-ins, self-repairs and trailing context are removed by cleanFreeText (src/lib/cleanup.js), the one
// cleanup every free-text field uses: "हाँ जी, मेरा नाम तो लक्ष्मी नारायण शर्मा है" -> "लक्ष्मी नारायण शर्मा".

// ---------------------------------------------------------------------------------------------------------
// One validator per field type.

/** A person's name. `someoneElse`: the father's, husband's or nominee's ("पिताजी का नाम …" leads in). */
export function validateName(text, { someoneElse = false } = {}) {
  // Numbers said as words are not a name: "एक दो तीन", "पंद्रह मार्च उन्नीस सौ अट्ठावन", "दो हज़ार रुपये"
  if (String(text ?? '').split(/\s+/).filter((w) => isNumberWord(w.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))).length >= 2) return fail('name_digits');
  const spoken = cleanFreeText(text, { kind: 'name', someoneElse });
  if (!spoken) return fail(String(text ?? '').trim() ? 'name_short' : 'empty');
  const caps = toBlockCapitals(spoken).replace(/[^A-Z0-9 .'-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\d/.test(caps)) return fail('name_digits');
  const letters = caps.replace(/[^A-Z]/g, '').length;
  if (letters < 2) return fail('name_short');
  if (caps.length > 60) return fail('name_long');
  return {
    ok: true,
    value: caps,
    display: caps,
    // Read back what was heard, in the script it was heard in (PROJECT_CONTEXT §5).
    speech: { hi: DEVANAGARI.test(spoken) ? spoken : titleCase(caps), en: titleCase(caps) },
  };
}

export function validateText(text, { address = false, place = false } = {}) {
  const spoken = cleanFreeText(text, { kind: address || place ? 'address' : 'text' });
  if (!spoken) return fail(String(text ?? '').trim() ? 'text_short' : 'empty');
  // A place ("मेरा गांव बलेवा है"): only the place's name is kept, read the way address parts are.
  const named = place ? placeName(spoken) : null;
  if (named) return { ok: true, value: named.value, display: named.display, speech: named.speech };
  const caps = toBlockCapitals(numberWordsToDigits(spoken)); // "गली नंबर तीन" -> GALI NUMBER 3
  if (caps.replace(/[^A-Z0-9]/g, '').length < 2) return fail('text_short');
  if (caps.length > 120) return fail('text_long');
  return { ok: true, value: caps, display: caps, speech: { hi: spoken, en: titleCase(caps) } };
}

export function validateMobile(text) {
  let digits = parseDigitString(text);
  if (!digits) return fail('no_number');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2); // +91
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length !== 10) return fail('mobile_length', { got: digits.length });
  if (!/^[6-9]/.test(digits)) return fail('mobile_start');
  return {
    ok: true,
    value: digits,
    display: `${digits.slice(0, 5)} ${digits.slice(5)}`,
    speech: { hi: digitsToSpeech(digits, 'hi'), en: digitsToSpeech(digits, 'en') },
  };
}

export function validatePin(text) {
  const digits = parseDigitString(text);
  if (!digits) return fail('no_number');
  if (digits.length !== 6) return fail('pin_length', { got: digits.length });
  if (digits.startsWith('0')) return fail('pin_start');
  return { ok: true, value: digits, display: digits, speech: { hi: digitsToSpeech(digits, 'hi'), en: digitsToSpeech(digits, 'en') } };
}

/** Account numbers come from the on-screen keypad and are never read aloud (privacy, PROJECT_CONTEXT T15). */
/** Digits typed on the keypad. An account number has 9–18 digits; a field can set its own range (customer ID). */
export function validateAccount(text, { min = 9, max = 18 } = {}) {
  const digits = String(text ?? '').replace(/\D/g, '');
  if (!digits) return fail('empty');
  if (digits.length < min || digits.length > max) {
    return min === 9 && max === 18 ? fail('account_length', { got: digits.length }) : fail('digits_length', { got: digits.length, min, max });
  }
  return { ok: true, value: digits, display: digits.replace(/(\d{4})(?=\d)/g, '$1 '), speech: null };
}

/** A PAN, typed on the PAN keypad: 5 letters, 4 digits, 1 letter (ABCDE1234F). Shown, never read aloud. */
export function validatePan(text) {
  const pan = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!pan) return fail('empty');
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return fail('pan_format');
  return { ok: true, value: pan, display: `${pan.slice(0, 5)} ${pan.slice(5, 9)} ${pan.slice(9)}`, speech: null };
}

/** A yes/no question ("क्या पता बदला है?"): value 'yes' or 'no', by the same matcher as every read-back. */
export function validateYesNo(text, { mobileOnly = false } = {}) {
  // "पता या मोबाइल बदला?": "only the mobile" ticks the change box but asks only for the new mobile number.
  // "पता बदला है", "घर बदल लिया": the change itself is the answer. A plain हाँ / नहीं is read as usual, and
  // wins over the change words when it contradicts them ("नहीं, कुछ नहीं बदला").
  const change = mobileOnly ? changeAnswer(text) : null;
  if (change === 'mobile') {
    return { ok: true, value: 'mobile', display: 'MOBILE ONLY', speech: { hi: 'सिर्फ़ मोबाइल नंबर बदला है', en: 'only the mobile number changed' } };
  }
  const plain = classifyYesNo(text);
  const answer = change && (plain === null || plain === 'unclear' || plain === change) ? change : plain;
  if (answer === 'yes') return { ok: true, value: 'yes', display: 'YES', speech: { hi: 'हाँ', en: 'yes' } };
  if (answer === 'no') return { ok: true, value: 'no', display: 'NO', speech: { hi: 'नहीं', en: 'no' } };
  return fail('yesno_unclear');
}

// An option button sends "option:<id>", so a tap always picks exactly that option.
const OPTION = /^option:([A-Za-z0-9_-]+)$/;
const chosen = (option) => ({
  ok: true,
  value: option.id,
  display: option.label_en.toUpperCase(),
  speech: { hi: option.label_hi, en: option.label_en },
});

const LESS = new Set(wordKeys('कम नीचे less below under within'));
const MORE = new Set(wordKeys('ज़्यादा ज्यादा अधिक ऊपर more above over'));
const NOTHING = new Set(wordKeys('zero nil nothing शून्य')); // and the phrase "कुछ नहीं", but never "नहीं" alone
const SOMETHING_NOT = wordKeys('कुछ नहीं');

// Income is asked per year. A period word turns what was said into a yearly amount: per month x12, per week
// x52; per day asks how many days a month there is work (days x 12 x the daily amount). पेंशन counts as monthly
// when it is the only amount said ("पेंशन बारह हज़ार"); with other sources ("पेंशन साठ हज़ार और ब्याज बीस हज़ार")
// it says nothing about the period.
const MONTHLY = new Set(wordKeys('महीने महीना महीनों माहवार मासिक माह महिना महिने mahina mahine month months monthly'));
const PENSION = new Set(wordKeys('पेंशन पेन्शन pension'));
const WEEKLY = new Set(wordKeys('हफ्ते हफ़्ते हफ्ता हफ़्ता हफ्तों सप्ताह week weekly'));
const DAILY = new Set(wordKeys('रोज़ रोज रोजाना रोज़ाना दिहाड़ी दिहाडी दिन din daily day'));
const YEARLY = new Set(wordKeys('साल सालाना वार्षिक बरस वर्ष year yearly annual annually saal'));
const DAY_COUNT = new Set(wordKeys('दिन din day days'));
const PER_YEAR = { month: 12, week: 52, year: 1 };
const NOT_EVEN = wordKeys('भी नहीं'); // "पचास हज़ार भी नहीं": less than fifty thousand
const BELOW_YEARLY = 100000; // a bare amount under one lakh may be monthly: ask which

export function periodOf(text) {
  const keys = wordKeys(text);
  const has = (words) => keys.some((k) => words.has(k));
  if (has(DAILY)) return 'day';
  if (has(WEEKLY)) return 'week';
  if (has(MONTHLY)) return 'month';
  if (has(YEARLY)) return 'year';
  if (has(PENSION) && amountRuns(text) === 1) return 'month';
  return null;
}

/** "रोज़ के तीन सौ, महीने में बीस दिन": the days a month (1-31, before दिन, with a month word) and the rest. */
function daysSaid(text) {
  const list = words(text);
  if (!list.some((w) => MONTHLY.has(wordKey(w)))) return null;
  for (let i = 0; i + 1 < list.length; i++) {
    const n = parseAmount(list[i]);
    if (DAY_COUNT.has(wordKey(list[i + 1])) && Number.isInteger(n) && n >= 1 && n <= 31) {
      return { days: n, rest: [...list.slice(0, i), ...list.slice(i + 2)].join(' ') };
    }
  }
  return null;
}

const spokenOf = (text) => String(text ?? '').trim().replace(/[,।॥;.…?!-]+$/u, '');

/**
 * An income band (Re-KYC "Gross annual income"): a tap, or a spoken amount placed in its band. In order:
 *   1. a correction keeps the corrected value ("तीन लाख नहीं, चार लाख"); "तीन लाख नहीं" alone asks again
 *   2. a range ("डेढ़ से दो लाख") is a range, not a sum
 *   3. a period makes it yearly ("महीने का दस हज़ार" -> 1,20,000); per day asks the days a month; no period and
 *      under one lakh asks "महीने का या साल का?"
 *   4. the band: "चालीस हज़ार सालाना" -> <50,000; "एक लाख से कम" -> 50,000-1 Lac; "कुछ नहीं" -> the lowest.
 * `clarify` is the question asked last time ({ kind: 'period' | 'days', min, max, spoken, adjust }), from the
 * error of the previous answer; the answer to it completes that amount. Bands: [{ id, label_en, label_hi, min,
 * max }] in rupees, max null for the top band.
 */
export function validateBand(text, bands, { clarify = null } = {}) {
  const tapped = OPTION.exec(String(text ?? '').trim());
  if (tapped) {
    const band = bands.find((b) => b.id === tapped[1]);
    return band ? chosen(band) : bandUnclear(bands);
  }
  return clarify ? answerClarify(text, bands, clarify) : bandOfAnswer(text, bands);
}

const bandUnclear = (bands) => fail('band_unclear', { options: { hi: bands.map((b) => b.label_hi), en: bands.map((b) => b.label_en) } });

function bandOfAnswer(text, bands) {
  const corrected = numberCorrection(text, { restate: true });
  if (corrected.negatedOnly) return fail('negated_only');
  const said = corrected.text;
  const period = periodOf(text); // from the whole answer: "साल भर में… अस्सी नहीं नब्बे हज़ार"
  const counted = period === 'day' ? daysSaid(said) : null;
  const range = parseAmountRange(counted ? counted.rest : said);
  const keys = wordKeys(said);
  if (range === null) {
    const saysNothing = keys.some((k, i) => k === SOMETHING_NOT[0] && keys[i + 1] === SOMETHING_NOT[1]);
    if (keys.some((k) => NOTHING.has(k)) || saysNothing) return bracketOf({ min: 0, max: 0, factor: 1, adjust: 0 }, bands);
    return bandUnclear(bands);
  }
  const notEven = keys.some((k, i) => k === NOT_EVEN[0] && keys[i + 1] === NOT_EVEN[1]);
  const adjust = range.range ? 0 : keys.some((k) => LESS.has(k)) || notEven ? -1 : keys.some((k) => MORE.has(k)) ? 1 : 0;
  const amount = { min: range.min, max: range.max, adjust, rangeSpoken: range.spoken, spoken: spokenOf(said) };
  if (period === 'day' && !counted) return fail('band_days', { clarify: { kind: 'days', ...amount } });
  if (period === null && range.max > 0 && range.max < BELOW_YEARLY) return fail('band_period', { clarify: { kind: 'period', ...amount } });
  const factor = period === 'day' ? counted.days * 12 : PER_YEAR[period] ?? 1;
  return bracketOf({ ...amount, factor }, bands);
}

/** The answer to "महीने का या साल का?" or "महीने में कितने दिन काम मिलता है?". A new amount starts over. */
function answerClarify(text, bands, clarify) {
  const n = parseAmount(text);
  const own = `${clarify.spoken}, ${spokenOf(text)}`;
  if (clarify.kind === 'period') {
    if (n !== null && n >= 1000) return bandOfAnswer(text, bands);
    const period = periodOf(text);
    if (period === 'day') return fail('band_days', { clarify: { ...clarify, kind: 'days' } });
    if (!period) return fail('band_period', { clarify });
    return bracketOf({ ...clarify, spoken: own, factor: PER_YEAR[period], readOwn: true }, bands);
  }
  if (n !== null && n > 31) return bandOfAnswer(text, bands);
  const everyDay = wordKeys(text).some((k) => DAILY.has(k) && !DAY_COUNT.has(k)); // "रोज़ मिलता है"
  const days = Number.isInteger(n) && n >= 1 ? n : everyDay ? 30 : null;
  if (!days) return fail('band_days', { clarify });
  return bracketOf({ ...clarify, spoken: own, factor: days * 12, readOwn: true }, bands);
}

// A band's own lower bound as its label says it: 1-3 Lac starts at 100001 on the form, but "एक से तीन लाख"
// (100000..300000) is that band.
const labelMin = (band) => (band.min % 10 === 1 ? band.min - 1 : band.min);
const yearlyHi = (n) => numberToWordsHI(n);

/**
 * The band of a yearly amount or range. A range inside one band is that band, read back with the person's own
 * words ("डेढ़ से दो लाख, यानी एक से तीन लाख"); across bands it asks which one is closer, naming only those. When a
 * period was converted, the read-back also says the yearly amount ("महीने का दस हज़ार, यानी साल का एक लाख बीस
 * हज़ार, एक से तीन लाख").
 */
function bracketOf({ min, max, factor, adjust = 0, spoken, rangeSpoken, readOwn = false }, bands) {
  const low = Math.round(min * factor);
  const high = Math.round(max * factor);
  const converted = factor !== 1 || readOwn; // a period was said or asked: read back the yearly amount too
  if (low === high) {
    const amount = low + adjust;
    const band = bands.find((b) => amount >= b.min && (b.max === null || amount <= b.max));
    if (!band) return bandUnclear(bands);
    if (!converted) return { ...chosen(band), amount };
    return {
      ...chosen(band),
      amount,
      speech: { hi: `${spoken}, यानी साल का ${yearlyHi(low)}, ${band.label_hi}`, en: `${spoken}, that is ${numberToWordsEN(low)} a year, ${band.label_en}` },
    };
  }
  const inside = bands.find((b) => labelMin(b) <= low && (b.max === null || high <= b.max));
  if (!inside) {
    const touched = bands.filter((b) => labelMin(b) < high && (b.max === null || low < b.max));
    return fail('band_span', { options: { hi: touched.map((b) => b.label_hi), en: touched.map((b) => b.label_en) } });
  }
  if (!converted) {
    // The band's own range said aloud ("एक से तीन लाख", "1 से 3 लाख") is just that band.
    if (low === labelMin(inside) && high === inside.max) return chosen(inside);
    return {
      ...chosen(inside),
      amount: { min: low, max: high },
      speech: { hi: `${rangeSpoken}, यानी ${inside.label_hi}`, en: `${rangeSpoken}, that is ${inside.label_en}` },
    };
  }
  return {
    ...chosen(inside),
    amount: { min: low, max: high },
    speech: {
      hi: `${spoken}, यानी साल का ${yearlyHi(low)} से ${yearlyHi(high)}, ${inside.label_hi}`,
      en: `${spoken}, that is ${numberToWordsEN(low)} to ${numberToWordsEN(high)} a year, ${inside.label_en}`,
    },
  };
}

export function validateAmount(text, { min = 1, max = 9999999 } = {}) {
  if (parseAmountRange(text)?.range) return fail('amount_range'); // "दो से तीन हज़ार": one amount is needed
  const amount = parseAmount(text);
  if (amount === null) return fail('no_number');
  if (!Number.isInteger(amount)) return fail('amount_fraction');
  if (amount < min) return fail('amount_min', { min });
  if (amount > max) return fail('amount_max', { max });
  return {
    ok: true,
    value: amount,
    display: `₹${formatIndian(amount)}`,
    speech: { hi: amountToSpeech(amount, 'hi'), en: amountToSpeech(amount, 'en') },
  };
}

export function validateDate(text, { today = new Date(), minAge = null, maxAge = null } = {}) {
  const date = parseDate(text, { today });
  if (!date) return fail('date_unclear');
  if (new Date(date.year, date.month - 1, date.day) > today) return fail('date_future');
  const age = ageOn(date, today);
  if (minAge !== null && age < minAge) return fail('age_too_young', { minAge });
  if (maxAge !== null && age > maxAge) return fail('age_too_old', { maxAge });
  return { ok: true, value: date, display: formatDate(date), speech: { hi: dateToSpeech(date, 'hi'), en: dateToSpeech(date, 'en') } };
}

/** A choice field: the option the answer picks (commands.js matchChoice: keywords in any order, ordinals). */
const FREE_FILLERS = new Set(
  wordKeys('मेरा मेरी मेरे हमारा हमारी हमारे अपना अपनी अपने वो वह ये यह है हैं था थी जी लगते लगती लगता होते होती नॉमिनी my our is the he she they nominee'),
);

/**
 * A choice field. With `freeOther` (the nominee relation), an answer that names no option but is clearly a
 * relation ("भतीजा") is kept as said: value 'other', display in capitals ("BHATIJA"), printed instead of OTHER.
 * Never for an unclear answer: a tie between options, a yes/no, or nothing but fillers.
 */
/** Several options at once (multiple-choice fields): value is the list of ids, read back joined with "और". */
const chosenMany = (options) => ({
  ok: true,
  value: options.map((o) => o.id),
  display: options.map((o) => o.label_en.toUpperCase()).join(', '),
  speech: { hi: options.map((o) => o.label_hi).join(' और '), en: options.map((o) => o.label_en).join(' and ') },
});

// Several at once, for a multiple-choice field: "options:salary_pension,agriculture" (the LLM's list, checked).
const OPTIONS = /^options:([A-Za-z0-9_-]+(?:,[A-Za-z0-9_-]+)*)$/;

export function validateChoice(text, choices, { freeOther = false, multiple = false } = {}) {
  const tapped = OPTION.exec(String(text ?? '').trim());
  if (tapped && choices.some((c) => c.id === tapped[1])) {
    const option = choices.find((c) => c.id === tapped[1]);
    return multiple ? chosenMany([option]) : chosen(option);
  }
  const listed = multiple ? OPTIONS.exec(String(text ?? '').trim()) : null;
  if (listed) {
    const ids = [...new Set(listed[1].split(','))];
    const picked = choices.filter((c) => ids.includes(c.id));
    if (picked.length === ids.length) return chosenMany(picked);
  }
  const unclear = () => fail('choice_unclear', { options: { hi: choices.map((c) => c.label_hi), en: choices.map((c) => c.label_en) } });
  // "आधार तो ना है, हाँ वोटर आईडी है": an option said with a negation is never chosen (commands.negatedOptions).
  const { mentioned, negated } = negatedOptions(text, choices);
  if (negated.size) {
    const positive = choices.filter((c) => mentioned.has(c.id) && !negated.has(c.id));
    if (!positive.length) return fail('negated_only');
    if (multiple) return chosenMany(positive);
    const pick = positive.length === 1 ? positive[0] : matchChoice(text, positive);
    return pick ? chosen(pick) : unclear();
  }
  if (multiple) {
    // "पेंशन आती है, थोड़ी खेती भी": every option whose words are heard is ticked (ordinals alone don't count).
    const scores = scoreOptions(text, choices);
    const picked = choices.filter((_, i) => scores[i] >= 10);
    if (picked.length) return chosenMany(picked);
  }
  const choice = multiple ? null : matchChoice(text, choices);
  if (choice) {
    return { ok: true, value: choice.id, display: choice.label_en.toUpperCase(), speech: { hi: choice.label_hi, en: choice.label_en } };
  }
  if (!freeOther || !choices.some((c) => c.id === 'other')) return unclear();
  if (Math.max(0, ...scoreOptions(text, choices)) > 0 || yesNoIntent(text) !== null) return unclear(); // a tie, "पता नहीं"
  const kept = cleanFreeText(text).split(/\s+/).filter((w) => w && !FREE_FILLERS.has(wordKey(w.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))));
  const spoken = kept.join(' ').replace(/[,।.?!]+$/u, '');
  const caps = toBlockCapitals(spoken).replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (caps.replace(/ /g, '').length < 2 || kept.length > 3) return unclear();
  const free = { ok: true, value: 'other', display: caps, speech: { hi: spoken, en: titleCase(caps) } };
  return multiple ? { ...free, value: ['other'] } : free;
}

const YEAR_WORDS = new Set(wordKeys('साल सालों वर्ष बरस year years saal sal'));
const MONTH_WORDS = new Set(wordKeys('महीना महीने महीनों मास month months mahina mahine'));

/** Deposit period in months, from "दो साल", "24 महीने", "36", "5 years". `allowed` lists valid month counts. */
export function validateMonths(text, { allowed = [12, 24, 36, 60] } = {}) {
  const n = parseAmount(text);
  const options = { hi: allowed.map((m) => `${numberToWordsHI(m)} महीने`), en: allowed.map((m) => `${m} months`) };
  if (n === null || parseAmountRange(text)?.range) return fail('months_unclear', { options }); // "दो-तीन साल"

  const keys = wordKeys(text);
  let months;
  if (keys.some((k) => YEAR_WORDS.has(k))) months = n * 12;
  else if (keys.some((k) => MONTH_WORDS.has(k))) months = n;
  else months = allowed.includes(n) ? n : n * 12; // a bare "5" means years; a bare "24" means months
  if (!allowed.includes(months)) return fail('months_not_allowed', { options });
  return {
    ok: true,
    value: months,
    display: `${months} MONTHS`,
    speech: { hi: `${numberToWordsHI(months)} महीने`, en: `${months} months` },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Dispatch by field type (src/forms/*.json), and picking among recognition alternatives.

const CORRECTED_TYPES = new Set(['amount', 'months', 'mobile', 'pin', 'date']);

export function validate(field, text, options = {}) {
  const { today = new Date() } = options;
  if (!String(text ?? '').trim()) return fail('empty');
  // A correction in a spoken number keeps the corrected value; "X नहीं" alone asks again (bands do this themselves).
  if (CORRECTED_TYPES.has(field.type)) {
    const corrected = numberCorrection(text, { restate: field.type === 'amount' });
    if (corrected.negatedOnly) return fail('negated_only');
    text = corrected.text;
  }
  switch (field.type) {
    case 'name':
      return validateName(text, { someoneElse: field.someone_else === true });
    case 'text':
      return validateText(text, { place: field.place === true });
    case 'address':
      return validateText(text, { address: true });
    case 'mobile':
      return validateMobile(text);
    case 'pin':
      return validatePin(text);
    case 'keypad':
      return validateAccount(text, field.digits || {});
    case 'pan':
      return validatePan(text);
    case 'yesno':
      return validateYesNo(text, { mobileOnly: field.mobile_only === true });
    case 'band':
      return validateBand(text, field.bands, { clarify: options.clarify ?? null });
    case 'amount':
      return validateAmount(text, { min: field.min ?? 1, max: field.max ?? 9999999 });
    case 'date':
      return validateDate(text, { today, minAge: field.minAge ?? null, maxAge: field.maxAge ?? null });
    case 'choice':
      return validateChoice(text, field.choices, { freeOther: field.free_other === true, multiple: field.multiple === true });
    case 'months':
      return validateMonths(text, { allowed: field.allowed });
    case 'address_part':
      return validateAddressPart(field, text, options);
    default:
      throw new Error(`validate: unknown field type "${field.type}"`);
  }
}

/**
 * One part of an address (field.slot: house, gali, village, district). One answer can fill several parts:
 * "हमारा गांव बलेवा है, घर नंबर 414" at the house question fills the house and the village (src/lib/address.js).
 * `fields` are the form's fields (the ones with a `slot` can be filled); `answered` are field ids already
 * confirmed, which another answer never overwrites. Returns, besides value/display/speech for the read-back of
 * every part found, `entries`: { fieldId: { value, display, speech, part } }, and { none: true } for an
 * optional part said to be empty. Errors: 'address_none' (this part is empty, nothing else said),
 * 'address_unclear' (nothing usable, only fillers).
 */
export function validateAddressPart(field, text, { fields = [], answered = [] } = {}) {
  const cleaned = cleanFreeText(text, { kind: 'address' }); // "हाँ जी, पानी की टंकी के पास" -> "पानी की टंकी के पास"
  if (!cleaned) return fail('address_unclear');
  const extracted = extractAddress(cleaned, { current: field.slot });
  const { none } = extracted;
  const done = new Set(answered);
  // Only the parts of the same address: the permanent and the mailing address are separate groups.
  const group = field.group ?? null;
  const bySlot = new Map(fields.filter((f) => f.slot && (f.group ?? null) === group).map((f) => [f.slot, f]));
  bySlot.set(field.slot, field);
  // No field for a separate city or district (Re-KYC): kept with the village, never dropped.
  const slots = bySlot.has('village') ? foldPlaces(extracted.slots, (slot) => bySlot.has(slot)) : extracted.slots;
  const entries = {};
  const parts = [];
  for (const slot of SLOT_ORDER) {
    const target = bySlot.get(slot);
    if (!target || (target.id !== field.id && done.has(target.id))) continue;
    if (slots[slot]) {
      let entry = formatPart(slot, slots[slot]);
      if (slot === 'pin') {
        const pin = validatePin(slots[slot].number);
        if (!pin.ok) continue;
        entry = { value: pin.value, display: pin.display, speech: { hi: `पिन कोड ${pin.speech.hi}`, en: `PIN code ${pin.speech.en}` }, part: '' };
      }
      entries[target.id] = entry;
      parts.push(entry);
    } else if (none.has(slot) && !target.required) {
      entries[target.id] = { value: null, display: '', speech: null, part: '', none: true };
    }
  }
  if (!parts.length) {
    if (none.has(field.slot)) return fail('address_none');
    return fail('address_unclear');
  }
  return {
    ok: true,
    value: entries[field.id] ? entries[field.id].value : undefined,
    display: parts.map((p) => p.part || p.display).join(', '),
    speech: { hi: parts.map((p) => p.speech.hi).join(', '), en: parts.map((p) => p.speech.en).join(', ') },
    entries,
  };
}

/**
 * Decision B: use the first recognition alternative that validates (alternatives come in Chrome's order;
 * confidence is never consulted). If none does, report the first alternative's error.
 */
export function pickValid(field, alternatives, options) {
  const heard = (alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean);
  if (!heard.length) return { ...fail('empty'), text: '', index: -1 };
  for (let i = 0; i < heard.length; i++) {
    const result = validate(field, heard[i], options);
    if (result.ok) return { ...result, text: heard[i], index: i };
  }
  return { ...validate(field, heard[0], options), text: heard[0], index: 0 };
}

// ---------------------------------------------------------------------------------------------------------
// Errors as one short sentence each (TTS rule: one short sentence per utterance).

const join = (list, lang) => (lang === 'hi' ? `${list.slice(0, -1).join(', ')} या ${list.at(-1)}` : `${list.slice(0, -1).join(', ')} or ${list.at(-1)}`);

const MESSAGES = {
  empty: { hi: () => 'कुछ सुनाई नहीं दिया।', en: () => "I didn't hear anything." },
  no_number: { hi: () => 'मुझे कोई नंबर समझ नहीं आया।', en: () => "I didn't catch a number." },
  mobile_length: {
    hi: (e) => `मोबाइल नंबर में दस अंक होने चाहिए, आपने ${numberToWordsHI(e.got)} बोले।`,
    en: (e) => `A mobile number has ten digits, I heard ${numberToWordsEN(e.got)}.`,
  },
  mobile_start: { hi: () => 'मोबाइल नंबर छह, सात, आठ या नौ से शुरू होता है।', en: () => 'A mobile number starts with six, seven, eight or nine.' },
  pin_length: {
    hi: (e) => `पिन कोड में छह अंक होते हैं, आपने ${numberToWordsHI(e.got)} बोले।`,
    en: (e) => `A PIN code has six digits, I heard ${numberToWordsEN(e.got)}.`,
  },
  pin_start: { hi: () => 'पिन कोड शून्य से शुरू नहीं होता।', en: () => "A PIN code can't start with zero." },
  digits_length: { hi: (e) => `यह नंबर ${numberToWordsHI(e.min)} से ${numberToWordsHI(e.max)} अंकों का होता है।`, en: (e) => `This number has ${e.min} to ${e.max} digits.` },
  pan_format: { hi: () => 'पैन में पहले पाँच अक्षर, फिर चार अंक, फिर एक अक्षर होता है।', en: () => 'A PAN has five letters, four digits and one letter.' },
  yesno_unclear: { hi: () => 'कृपया हाँ या नहीं बोलिए।', en: () => 'Please say yes or no.' },
  band_unclear: { hi: () => 'साल भर की कमाई बताइए, जैसे पचास हज़ार, या नीचे बटन दबाइए।', en: () => 'Say the yearly income, like fifty thousand, or press a button below.' },
  account_length: { hi: () => 'खाता संख्या में नौ से अठारह अंक होते हैं।', en: () => 'An account number has nine to eighteen digits.' },
  band_period: { hi: () => 'महीने का या साल का?', en: () => 'Per month or per year?' },
  band_days: { hi: () => 'महीने में लगभग कितने दिन काम मिलता है?', en: () => 'About how many days a month do you get work?' },
  negated_only: { hi: () => 'तो सही जवाब बताइए।', en: () => 'Then please tell me the right one.' },
  band_span: { hi: (e) => `इनमें से किसके ज़्यादा पास है: ${join(e.options.hi, 'hi')}?`, en: (e) => `Which is closer: ${join(e.options.en, 'en')}?` },
  amount_range: { hi: () => 'एक ही रकम बताइए, जैसे पाँच हज़ार।', en: () => 'Please say one amount, like five thousand.' },
  amount_fraction: { hi: () => 'रकम पूरे रुपयों में बताइए।', en: () => 'Please say the amount in whole rupees.' },
  amount_min: { hi: (e) => `कम से कम ${amountToSpeech(e.min, 'hi')} होने चाहिए।`, en: (e) => `The minimum is ${amountToSpeech(e.min, 'en')}.` },
  amount_max: { hi: (e) => `रकम ${amountToSpeech(e.max, 'hi')} से ज़्यादा नहीं हो सकती।`, en: (e) => `The amount can't be more than ${amountToSpeech(e.max, 'en')}.` },
  date_unclear: { hi: () => 'तारीख समझ नहीं आई।', en: () => "I didn't understand the date." },
  date_future: { hi: () => 'यह तारीख आगे की है।', en: () => 'That date is in the future.' },
  age_too_young: { hi: (e) => `उम्र कम से कम ${numberToWordsHI(e.minAge)} साल होनी चाहिए।`, en: (e) => `The age must be at least ${e.minAge}.` },
  age_too_old: { hi: () => 'यह तारीख सही नहीं लगती।', en: () => "That date doesn't look right." },
  name_short: { hi: () => 'कृपया पूरा नाम बोलिए।', en: () => 'Please say the full name.' },
  name_long: { hi: () => 'नाम बहुत लंबा है।', en: () => 'That name is too long.' },
  name_digits: { hi: () => 'नाम में अंक नहीं हो सकते।', en: () => "A name can't contain numbers." },
  text_short: { hi: () => 'कुछ समझ नहीं आया।', en: () => "I didn't catch that." },
  text_long: { hi: () => 'यह बहुत लंबा है, थोड़ा छोटा बोलिए।', en: () => "That's too long, please say it shorter." },
  address_unclear: { hi: () => 'पता समझ नहीं आया, फिर से बताइए।', en: "I didn't catch the address, please say it again." },
  address_none: { hi: () => 'यह भरना ज़रूरी है।', en: 'This one has to be filled.' },
  choice_unclear: { hi: (e) => `कृपया बोलिए: ${join(e.options.hi, 'hi')}।`, en: (e) => `Please say ${join(e.options.en, 'en')}.` },
  months_unclear: { hi: (e) => `कृपया बोलिए: ${join(e.options.hi, 'hi')}।`, en: (e) => `Please say ${join(e.options.en, 'en')}.` },
  months_not_allowed: { hi: (e) => `इनमें से चुनिए: ${join(e.options.hi, 'hi')}।`, en: (e) => `Please choose ${join(e.options.en, 'en')}.` },
};

/** One short sentence explaining a validation error, in 'hi' or 'en'. */
export function explainError(error, lang = 'hi') {
  const message = MESSAGES[error?.code] || MESSAGES.text_short;
  return message[lang === 'en' ? 'en' : 'hi'](error);
}

