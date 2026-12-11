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
import { matchChoice, scoreOptions, yesNoIntent, classifyYesNo, classifyChange } from './commands.js';
import { extractAddress, formatPart, SLOT_ORDER } from './address.js';
import { wordKey, wordKeys } from './text.js';
import {
  parseAmount, parseAmountRange, parseDigitString, parseDate, ageOn, formatDate, dateToSpeech, amountToSpeech, digitsToSpeech,
  numberToWordsHI, numberToWordsEN, numberWordsToDigits, isNumberWord,
} from './numbers.js';
import { cleanFreeText } from './cleanup.js';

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

export function validateText(text, { address = false } = {}) {
  const spoken = cleanFreeText(text, { kind: address ? 'address' : 'text' });
  if (!spoken) return fail(String(text ?? '').trim() ? 'text_short' : 'empty');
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
  if (mobileOnly && classifyChange(text) === 'mobile') {
    return { ok: true, value: 'mobile', display: 'MOBILE ONLY', speech: { hi: 'सिर्फ़ मोबाइल नंबर बदला है', en: 'only the mobile number changed' } };
  }
  const answer = classifyYesNo(text);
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

/**
 * An income band (Re-KYC "Gross annual income"): a tap, or a spoken amount placed in its band. "चालीस हज़ार" ->
 * <50,000; "एक लाख से कम" -> 50,000-1 Lac (just under); "पंद्रह लाख से ज़्यादा" -> >15 Lac; "कुछ नहीं" -> the lowest.
 * Bands: [{ id, label_en, label_hi, min, max }] in rupees, max null for the top band.
 */
export function validateBand(text, bands) {
  const unclear = () => fail('band_unclear', { options: { hi: bands.map((b) => b.label_hi), en: bands.map((b) => b.label_en) } });
  const tapped = OPTION.exec(String(text ?? '').trim());
  if (tapped) {
    const band = bands.find((b) => b.id === tapped[1]);
    return band ? chosen(band) : unclear();
  }
  const range = parseAmountRange(text);
  if (range?.range) return bandOfRange(range, bands);
  const keys = wordKeys(text);
  let amount = parseAmount(text);
  if (amount === null) {
    const saysNothing = keys.some((k, i) => k === SOMETHING_NOT[0] && keys[i + 1] === SOMETHING_NOT[1]);
    if (keys.some((k) => NOTHING.has(k)) || saysNothing) amount = 0;
    else return unclear();
  }
  if (keys.some((k) => LESS.has(k))) amount -= 1;
  else if (keys.some((k) => MORE.has(k))) amount += 1;
  const band = bands.find((b) => amount >= b.min && (b.max === null || amount <= b.max));
  return band ? { ...chosen(band), amount } : unclear();
}

// A band's own lower bound as its label says it: 1-3 Lac starts at 100001 on the form, but "एक से तीन लाख"
// (100000..300000) is that band.
const labelMin = (band) => (band.min % 10 === 1 ? band.min - 1 : band.min);

/**
 * A range of income ("डेढ़ से दो लाख"): inside one band, that band, read back with the person's own words
 * ("डेढ़ से दो लाख, यानी एक से तीन लाख"). Across bands: ask which one is closer, naming only those bands.
 */
function bandOfRange(range, bands) {
  const inside = bands.find((b) => labelMin(b) <= range.min && (b.max === null || range.max <= b.max));
  if (inside) {
    // The band's own label said aloud ("एक से तीन लाख") is just that band.
    if (wordKeys(range.spoken).join(' ') === wordKeys(inside.label_hi).join(' ')) return chosen(inside);
    return {
      ...chosen(inside),
      amount: { min: range.min, max: range.max },
      speech: { hi: `${range.spoken}, यानी ${inside.label_hi}`, en: `${range.spoken}, that is ${inside.label_en}` },
    };
  }
  const touched = bands.filter((b) => labelMin(b) < range.max && (b.max === null || range.min < b.max));
  return fail('band_span', { options: { hi: touched.map((b) => b.label_hi), en: touched.map((b) => b.label_en) } });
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

export function validateChoice(text, choices, { freeOther = false, multiple = false } = {}) {
  const tapped = OPTION.exec(String(text ?? '').trim());
  if (tapped && choices.some((c) => c.id === tapped[1])) {
    const option = choices.find((c) => c.id === tapped[1]);
    return multiple ? chosenMany([option]) : chosen(option);
  }
  if (multiple) {
    // "पेंशन आती है, थोड़ी खेती भी": every option whose words are heard is ticked (ordinals alone don't count).
    const scores = scoreOptions(text, choices);
    const picked = choices.filter((_, i) => scores[i] >= 10);
    if (picked.length) return chosenMany(picked);
  }
  const choice = multiple ? null : matchChoice(text, choices);
  const unclear = () => fail('choice_unclear', { options: { hi: choices.map((c) => c.label_hi), en: choices.map((c) => c.label_en) } });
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

export function validate(field, text, options = {}) {
  const { today = new Date() } = options;
  if (!String(text ?? '').trim()) return fail('empty');
  switch (field.type) {
    case 'name':
      return validateName(text, { someoneElse: field.someone_else === true });
    case 'text':
      return validateText(text);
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
      return validateBand(text, field.bands);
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
  const { slots, none } = extractAddress(cleaned, { current: field.slot });
  const done = new Set(answered);
  // Only the parts of the same address: the permanent and the mailing address are separate groups.
  const group = field.group ?? null;
  const bySlot = new Map(fields.filter((f) => f.slot && (f.group ?? null) === group).map((f) => [f.slot, f]));
  bySlot.set(field.slot, field);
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

