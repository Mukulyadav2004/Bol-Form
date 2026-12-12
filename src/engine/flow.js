// The Bol-Form state machine (PROJECT_CONTEXT §6) as one pure reducer. Real voice, typed answers, big buttons
// and demo mode all dispatch the same actions; nothing here touches the browser.
//
// Every transition that needs the user sets a new `turn`:
//   { id, say: { hi, en } | null, listen, recogLang, print }
// The effect runner (runner.js) speaks say[state.lang], then (if listen) opens the mic once and dispatches
// what it heard. A new turn id always cancels whatever the previous turn was still doing.
//
// Phases: idle → language → consent → choose_form → field (ask ⇄ confirm)* → review → printed → idle

import { pickValid, explainError } from '../lib/validators.js';
import { yesNoIntent, readBackIntent, matchCommand, matchChoice } from '../lib/commands.js';
import { scrubSensitive, withoutScrubbed } from '../lib/privacy.js';
import { wordKeys } from '../lib/text.js';
import { stateOfPin } from '../lib/address.js';
import { perturb } from '../lib/trap.js';
import { askableFields, getForm, usesKeypad } from '../forms/index.js';

export const MAX_ATTEMPTS = 3; // the same field failing this often hands over to staff and typing (§6)
export const MAX_SILENCES = 2; // this many silences in a row stops the mic and opens the typed box (§6)

// Decision D: nothing is kept for the next person.
export const WARN_AFTER_MS = 90_000; // no activity: "are you still there?"
export const RESET_AFTER_MS = 120_000; // no activity: clear everything and go back to the start screen
export const AFTER_PRINT_MS = 60_000; // after printing: clear everything (afterprint can't tell print from cancel)
export const PAUSED_RESET_MS = 600_000; // paused ("रुको"): no "are you still there?", only a silent clear after 10 minutes

// "हाँ या नहीं बोलिए" ends the first read-backs of a session only; by then people know what to say. It comes back
// whenever a read-back is asked again (unclear answer, "दोबारा", silence) or the field has already failed once.
export const YES_NO_HINTS = 2;

export const LANGUAGES = [
  { id: 'hi', label_hi: 'हिंदी', label_en: 'Hindi', keywords: ['हिन्दी', 'hindi'] },
  { id: 'en', label_hi: 'इंग्लिश', label_en: 'English', keywords: ['अंग्रेज़ी', 'अंग्रेजी', 'angrezi', 'english'] },
];

// ---------------------------------------------------------------------------------------------------------
// What the app says. One short sentence per utterance (T6); speech.js splits on । ? ! and full stops.

const say = (hi, en = hi) => ({ hi, en });

/** Join phrases into one turn's text, skipping nulls: join(P.again, question). */
export function join(...parts) {
  const list = parts.filter(Boolean);
  if (!list.length) return null;
  return { hi: list.map((p) => p.hi).join(' '), en: list.map((p) => p.en).join(' ') };
}

const listOf = (items, lang) => {
  const or = lang === 'hi' ? 'या' : 'or';
  if (items.length < 3) return items.join(` ${or} `);
  return `${items.slice(0, -1).join(', ')}, ${or} ${items.at(-1)}`;
};

export const P = {
  language: say('हिंदी या इंग्लिश? Hindi or English?'),
  // Yes/no questions end by naming the two short answers; the buttons say the same (हाँ / नहीं).
  consent: say(
    'आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है, कुछ भी सेव नहीं होगा। आगे बढ़ें? हाँ या नहीं बोलिए।',
    'Your details are only used to fill the form, nothing is saved. Shall we continue? Say yes or no.',
  ),
  bye: say('ठीक है, धन्यवाद। नमस्ते।', 'All right, thank you. Goodbye.'),
  chooseForm: (forms) =>
    say(
      `कौनसा फ़ॉर्म भरना है? बोलिए, ${listOf(forms.map((f) => f.choice.label_hi), 'hi')}।`,
      `Which form do you want to fill? Say ${listOf(forms.map((f) => f.choice.label_en), 'en')}.`,
    ),
  // Generic form noun without a form name ("पर्ची भरनी है", "फॉर्म भरना है"): ask which one specifically.
  whichForm: (forms) =>
    say(
      `कौन सी पर्ची भरनी है? बोलिए, ${listOf(forms.map((f) => f.choice.label_hi), 'hi')}।`,
      `Which form do you want to fill? Say ${listOf(forms.map((f) => f.choice.label_en), 'en')}.`,
    ),
  // A yes/no or a choice that was unclear (nothing matched, a tie, "हाँ नहीं"): ask again, pointing at the buttons.
  unclear: say('माफ़ कीजिए, समझ नहीं आया। आप नीचे बटन भी दबा सकते हैं।', "Sorry, I didn't catch that. You can also press a button below."),
  notUnderstood: say('माफ़ कीजिए, समझ नहीं आया।', "Sorry, I didn't understand."),
  // A PAN, OTP, ATM PIN, account number, customer ID or Aadhaar number was said: it is not kept (src/lib/privacy.js).
  noNumbers: say('कृपया यह नंबर बोलकर न बताएं।', 'Please do not say this number out loud.'),
  // The read-back. `hint` adds "हाँ या नहीं बोलिए" (see YES_NO_HINTS).
  confirm: (pending, { hint = true } = {}) => {
    const tail = hint ? { hi: ' हाँ या नहीं बोलिए।', en: ' Say yes or no.' } : { hi: '', en: '' };
    if (!pending.speech) {
      return say(`स्क्रीन पर लिखा नंबर देखिए। सही है?${tail.hi}`, `Please check the number on the screen. Is it right?${tail.en}`);
    }
    const [hi, en] = { typed: ['लिखा', 'typed'], button: ['चुना', 'chose'] }[pending.via] || ['कहा', 'said'];
    return say(`आपने ${hi}: ${pending.speech.hi}। सही है?${tail.hi}`, `You ${en}: ${pending.speech.en}. Is that right?${tail.en}`);
  },
  ok: say('ठीक है।', 'OK.'),
  again: say('ठीक है, फिर से बताइए।', 'All right, please tell me again.'),
  slowly: say('कृपया धीरे-धीरे बोलिए।', 'Please speak slowly.'),
  staff: say('कृपया स्टाफ़ की मदद लें, या नीचे लिखकर भरें।', 'Please ask the staff for help, or type it below.'),
  typeOrTap: say('कृपया बटन दबाइए, या नीचे लिखिए।', 'Please press a button, or type below.'),
  filled: say('फ़ॉर्म भर गया।', 'The form is filled.'),
  firstField: say('यह पहला सवाल है।', 'This is the first question.'),
  required: say('यह भरना ज़रूरी है।', 'This one has to be filled.'),
  skipped: say('ठीक है, छोड़ दिया।', 'OK, skipped.'),
  paused: say('ठीक है, रुक गया हूँ। जारी रखने के लिए बटन दबाइए।', 'OK, I have paused. Press the button to continue.'),
  reviewHow: say('सब सही है तो बोलिए, प्रिंट करो।', 'If everything is right, say print.'),
  reviewChange: say('कुछ बदलना हो तो उसका नाम बोलिए, जैसे नाम बदलो।', 'To change something, say its name, like change name.'),
  reviewWhat: say('क्या बदलना है? उसका नाम बोलिए, या स्क्रीन पर दबाइए।', 'What should I change? Say its name, or tap it on the screen.'),
  printed: say('फ़ॉर्म तैयार है। कृपया साइन करके काउंटर पर जमा करें।', 'The form is ready. Please sign it and hand it in at the counter.'),
  afterPrint: say(
    'दोबारा प्रिंट के लिए बोलिए, प्रिंट। नया फ़ॉर्म भरना हो तो बोलिए, नया फ़ॉर्म।',
    'To print again, say print. To fill a new form, say new form.',
  ),
  leaveAsk: say('यह फ़ॉर्म छोड़कर नया शुरू करें? हाँ या नहीं बोलिए।', 'Leave this form and start again? Say yes or no.'),
  thanks: say('धन्यवाद। नमस्ते।', 'Thank you. Goodbye.'),
  stillThere: say('क्या आप अभी भी यहाँ हैं? जारी रखने के लिए बटन दबाइए।', 'Are you still there? Press the button to continue.'),
};

const NEW_FORM_WORDS = new Set(wordKeys('नया नई नए दूसरा दूसरी अगला new another next'));
const GENERIC_FORM_WORDS = new Set(wordKeys('पर्ची parchi स्लिप slip फ़ॉर्म फॉर्म form'));
const saysGenericForm = (alternatives) => alternatives.some((alt) => wordKeys(alt).some((k) => GENERIC_FORM_WORDS.has(k)));

const PRINT_WORDS = new Set(wordKeys('प्रिंट प्रिंटआउट छापो छापिए छाप print printout'));
const saysPrint = (alternatives) => alternatives.some((alt) => wordKeys(alt).some((k) => PRINT_WORDS.has(k)));

/** The short spoken summary on the review screen: fields marked "summary" in the form JSON. */
export function summaryOf(form, values) {
  const parts = askableFields(form, values)
    .filter((f) => f.summary && values[f.id]?.speech)
    .map((f) => say(`${f.label_hi}: ${values[f.id].speech.hi}।`, `${f.label_en}: ${values[f.id].speech.en}.`));
  return join(...parts);
}

// ---------------------------------------------------------------------------------------------------------
// State

export function initialState({ forms, seq = 0 } = {}) {
  return {
    forms,
    phase: 'idle',
    lang: 'hi',
    startedAt: 0, // ms; fixes "today" for the printed date and age checks
    formId: null,
    fieldId: null,
    step: 'ask', // field phase: 'ask' (waiting for an answer) or 'confirm' (waiting for yes/no on `pending`)
    values: {}, // fieldId -> { value, display, speech, text, via }; value null = skipped
    pending: null, // the answer being read back in the confirm step
    readBacks: 0, // read-backs said this session (see YES_NO_HINTS)
    trap: [], // read-back check (?trap=…): field ids whose first read-back says a deliberately wrong value
    trapped: {}, // field id -> true once its wrong read-back has been said
    trapLog: [], // [{ field, shown, truth, said: 'yes' | 'no' | 'corrected' }]
    attempts: 0, // failed answers on the current field (invalid, or "no" to the read-back)
    silences: 0, // no-speech results in a row
    typedOpen: false, // the typed answer box is open
    micOff: false, // recognition can't work here (blocked, unsupported, network): keep talking, stop listening
    micError: null, // why the mic is off: { code, kind, message, fix } from speech.js, shown until the mic works
    paused: false, // "रुको": nothing is said or heard until the continue button
    warned: false, // the inactivity warning is showing
    clarify: null, // a follow-up question about the current answer ("महीने का या साल का?"): { fieldId, say, ... }
    leaving: false, // "नया फ़ॉर्म" asked mid-form: waiting for yes (clear it, back to the start screen) or no (carry on)
    heard: null, // the last thing heard or typed, for the screen
    notice: null, // why the question is being asked again ({ hi, en }), for the screen
    prompt: null, // the last thing said, for the screen (stays when a turn says nothing)
    seq, // turn counter, kept across resets so every turn id is new
    turn: null,
  };
}

export const currentForm = (state) => getForm(state.forms, state.formId);
export const currentField = (state) => askableFields(currentForm(state)).find((f) => f.id === state.fieldId) || null;

/** Start a new turn: say something, then (unless the mic is off) listen once. */
function withTurn(state, text, { listen = true, print = false } = {}) {
  const field = state.phase === 'field' ? currentField(state) : null;
  const seq = state.seq + 1;
  const recogLang = field?.recogLang || (state.lang === 'en' ? 'en-IN' : 'hi-IN'); // decision A
  return {
    ...state,
    seq,
    prompt: text || state.prompt,
    turn: { id: seq, say: text, listen: listen && !state.micOff, recogLang, print },
  };
}

const questionOf = (field) => say(field.question_hi, field.question_en);
const listensFor = (field) => !usesKeypad(field); // account number, customer ID, PAN: typed on the keypad, never spoken (T15)
const firstAlt = (alternatives) => String(alternatives?.[0] ?? '').trim();

/** The same, for the answer to a read-back: only clear yes/no words count (readBackIntent). */
export function readBackOf(alternatives) {
  for (const alt of alternatives || []) {
    const intent = readBackIntent(alt);
    if (intent) return intent;
  }
  return null;
}

/**
 * 'yes' | 'no' | 'unclear' | null, from the first alternative (Chrome's order; never confidence) that has any
 * yes/no words. A contradiction there ("हाँ नहीं") is 'unclear': it is not overruled by a later alternative.
 */
export function yesNoOf(alternatives) {
  for (const alt of alternatives || []) {
    const intent = yesNoIntent(alt);
    if (intent) return intent;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Opening: language, consent, form choice (decision C: language first, so consent is in the chosen language)

// The prefix (why it is asked again) is also the notice on screen; a new step starts without one.
function enterLanguage(state, prefix = null) {
  return withTurn({ ...state, phase: 'language', notice: prefix }, join(prefix, P.language));
}

function enterConsent(state, prefix = null) {
  return withTurn({ ...state, phase: 'consent', notice: prefix }, join(prefix, P.consent));
}

function enterChooseForm(state, prefix = null) {
  return withTurn({ ...state, phase: 'choose_form', notice: prefix }, join(prefix, P.chooseForm(state.forms)));
}

function chooseForm(state, formId) {
  const form = getForm(state.forms, formId);
  if (!form) return enterChooseForm(state, P.notUnderstood);
  const first = askableFields(form, {})[0];
  return enterField({ ...state, formId, values: {} }, first.id);
}

/** Ask a field's question from scratch. */
function enterField(state, fieldId, prefix = null) {
  const next = { ...state, phase: 'field', fieldId, step: 'ask', pending: null, clarify: null, attempts: 0, silences: 0, typedOpen: state.micOff, notice: null };
  const field = currentField(next);
  return withTurn(next, join(prefix, questionOf(field)), { listen: listensFor(field) });
}

/** The question of an opening step, for the screen (the spoken turn may also carry a notice in front). */
export function openingQuestion(state) {
  if (state.phase === 'language') return P.language;
  if (state.phase === 'consent') return P.consent;
  if (state.phase === 'choose_form') return P.chooseForm(state.forms);
  return null;
}

/** Say the current phase's question again (after silence, "repeat", an unclear answer…). */
export function reask(state, prefix = null) {
  state = { ...state, notice: prefix, leaving: false };
  switch (state.phase) {
    case 'language':
      return enterLanguage(state, prefix);
    case 'consent':
      return enterConsent(state, prefix);
    case 'choose_form':
      return enterChooseForm(state, prefix);
    case 'field': {
      const field = currentField(state);
      if (state.step === 'confirm') return withTurn(state, join(prefix, P.confirm(state.pending, { hint: true })));
      if (state.clarify?.fieldId === field.id) return withTurn(state, join(prefix, state.clarify.say));
      return withTurn(state, join(prefix, questionOf(field)), { listen: listensFor(field) });
    }
    case 'review':
      return withTurn(state, join(prefix, P.reviewHow));
    case 'printed':
      return withTurn(state, join(prefix, P.afterPrint));
    default:
      return state;
  }
}

function answerOpening(state, alternatives) {
  const text = firstAlt(alternatives);
  const command = matchCommand(text);
  if (command && ['repeat', 'explain', 'back'].includes(command.type)) return reask(state);

  if (state.phase === 'language') {
    const lang = alternatives.map((alt) => matchChoice(alt, LANGUAGES)).find(Boolean)?.id;
    return lang ? enterConsent({ ...state, lang }) : reask(state, P.unclear);
  }
  if (state.phase === 'consent') {
    const answer = yesNoOf(alternatives);
    if (answer === 'yes') return enterChooseForm(state);
    if (answer === 'no') return decline(state);
    return reask(state, P.unclear);
  }
  // choose_form
  const choices = state.forms.map((f) => ({ id: f.id, ...f.choice }));
  const picked = alternatives.map((alt) => matchChoice(alt, choices)).find(Boolean);
  if (picked) return chooseForm(state, picked.id);
  if (state.forms.length === 1 && yesNoOf(alternatives) === 'yes') return chooseForm(state, state.forms[0].id);
  if (saysGenericForm(alternatives)) {
    const ask = P.whichForm(state.forms);
    return withTurn({ ...state, phase: 'choose_form', notice: ask }, ask);
  }
  return reask(state, P.unclear);
}

/** "No" to consent: say goodbye and go back to the start screen with nothing kept. */
function decline(state) {
  const fresh = initialState({ forms: state.forms, seq: state.seq });
  return withTurn({ ...fresh, lang: state.lang }, P.bye, { listen: false });
}

// ---------------------------------------------------------------------------------------------------------
// The field loop: ASK → LISTEN → (validate) → CONFIRM → next field

// What validation needs besides the answer: today (age checks) and, for addresses, which other parts the
// answer may fill (the form's fields) and which are already confirmed (never overwritten).
export const validateOptions = (state) => ({
  clarify: state.clarify?.fieldId === state.fieldId ? state.clarify : null,
  today: new Date(state.startedAt),
  fields: askableFields(currentForm(state)),
  answered: Object.keys(state.values),
});

function answerField(state, alternatives, via) {
  const field = currentField(state);
  let command = matchCommand(firstAlt(alternatives), { fields: askableFields(currentForm(state), state.values) });
  // "पता बदला है", "घर बदल लिया" to "has your address changed?" is the answer, not "change a field".
  if (command?.type === 'change' && field.mobile_only && state.step === 'ask' && pickValid(field, alternatives, validateOptions(state)).ok) {
    command = null;
  }
  if (command) return fieldCommand(state, command);
  // An address part: one answer can fill several parts, so it is read before any yes/no
  // ("गली नहीं है, गाँव बलेवा" skips the gali and fills the village).
  if (state.step === 'ask' && field.type === 'address_part') {
    const result = pickValid(field, alternatives, validateOptions(state));
    if (result.ok) return toConfirm(state, result, via);
    if (result.error.code === 'address_none') return field.required ? reask(state, P.required) : fieldCommand(state, { type: 'skip' });
    return failAttempt(state, result.error);
  }
  // "नहीं है" / "no" to an optional question means skip it.
  if (state.step === 'ask' && !field.required && yesNoOf(alternatives) === 'no') return fieldCommand(state, { type: 'skip' });
  if (state.step === 'confirm') {
    const answer = readBackOf(alternatives);
    if (answer === 'yes') return acceptPending(state);
    if (answer === 'no') return rejectPending(state);
    // "हाँ नहीं", "शायद", "पता नहीं", a bare "जी" or "अच्छा": ask again. Never take them as the new value.
    if (answer === 'unclear') return reask(state, P.unclear);
    // No yes/no words at all: maybe the corrected value straight away ("नहीं" left out). Otherwise ask again.
    const result = pickValid(field, alternatives, { ...validateOptions(state), clarify: null });
    if (!result.ok) return result.error.clarify ? askClarify({ ...state, step: 'ask', pending: null }, result.error) : reask(state, P.unclear);
    return toConfirm(state.pending?.trap ? logTrap(state, 'corrected') : state, result, via);
  }
  const result = pickValid(field, alternatives, validateOptions(state));
  if (!result.ok) return result.error.clarify ? askClarify(state, result.error) : failAttempt(state, result.error);
  // A yes/no question is its own confirmation: "क्या पता बदला है? नहीं" needs no "आपने कहा: नहीं। सही है?".
  if (field.confirm === false) return acceptPending({ ...state, pending: { value: result.value, display: result.display, speech: result.speech, text: result.text, via } });
  return toConfirm(state, result, via);
}

/**
 * A follow-up question about the answer just given ("महीने का या साल का?", "महीने में कितने दिन काम मिलता
 * है?"): not a failure the first time. The next answer is read together with what was kept (validators.js).
 * The same question again counts as a failed try, so it still hands over after the third.
 */
function askClarify(state, error) {
  const question = say(explainError(error, 'hi'), explainError(error, 'en'));
  const again = state.clarify?.fieldId === state.fieldId && state.clarify.kind === error.clarify.kind;
  const next = { ...state, clarify: { ...error.clarify, fieldId: state.fieldId, say: question } };
  return again ? retryField(next, null) : withTurn({ ...next, notice: null }, question);
}

/** Read the answer back (PROJECT_CONTEXT §6 CONFIRM). Account numbers are only shown, never read aloud. */
function toConfirm(state, result, via) {
  let pending = { value: result.value, display: result.display, speech: result.speech, text: result.text, via };
  if (result.entries) pending.entries = result.entries; // an address answer that fills several fields
  // Read-back check (?trap=…): once per listed field, read back a deliberately wrong value. The real one is
  // kept in pending.trap.truth, and it is the one that gets stored.
  let { trapped } = state;
  if (state.trap.includes(state.fieldId) && !trapped[state.fieldId] && !pending.entries) {
    const wrong = perturb(currentField(state), pending);
    if (wrong) {
      pending = { ...pending, ...wrong, trap: { truth: pending } };
      trapped = { ...trapped, [state.fieldId]: true };
    }
  }
  const hint = state.readBacks < YES_NO_HINTS || state.attempts > 0;
  return withTurn({ ...state, step: 'confirm', pending, trapped, clarify: null, notice: null, readBacks: state.readBacks + 1 }, P.confirm(pending, { hint }));
}

/** Note how the person answered a deliberately wrong read-back. */
function logTrap(state, said) {
  const { pending } = state;
  const entry = { field: state.fieldId, shown: pending.display, truth: pending.trap.truth.display, said };
  return { ...state, trapLog: [...state.trapLog, entry] };
}

function acceptPending(state) {
  // "हाँ" to a deliberately wrong read-back: noted as missed, and the real value is what gets stored.
  if (state.pending?.trap) state = { ...logTrap(state, 'yes'), pending: state.pending.trap.truth };
  const { pending } = state;
  // An address answer stores every part it filled; the questions for those parts are then skipped (goNext).
  const filled = pending.entries
    ? Object.fromEntries(
        Object.entries(pending.entries).map(([id, entry]) => [id, { ...entry, text: pending.text, via: entry.none ? 'skip' : pending.via }]),
      )
    : { [state.fieldId]: pending };
  // A state that follows from the PIN code (state_from_pin) is filled from it and said, not asked.
  let prefix = P.ok;
  for (const f of currentForm(state).fields) {
    const pin = filled[f.state_from_pin]?.value;
    if (!pin || f.id in state.values || f.id in filled) continue;
    const found = stateOfPin(pin);
    if (!found) continue;
    const en = found.print.toLowerCase().replace(/(^|\s)\w/g, (c) => c.toUpperCase());
    filled[f.id] = { value: found.print, display: found.print, speech: { hi: found.hi, en }, text: '', via: 'pin' };
    prefix = say(`ठीक है। राज्य ${found.hi}।`, `OK. The state is ${en}.`);
  }
  return goNext({ ...state, values: { ...state.values, ...filled }, pending: null }, prefix);
}

/** "No" to the read-back counts as a failed attempt: it was misheard. */
function rejectPending(state) {
  // "नहीं" to a deliberately wrong read-back: noted as caught, then the real value is read back normally.
  if (state.pending?.trap) {
    const truth = state.pending.trap.truth;
    return toConfirm(logTrap(state, 'no'), truth, truth.via);
  }
  return retryField({ ...state, step: 'ask', pending: null }, P.again);
}

function failAttempt(state, error) {
  return retryField(state, say(explainError(error, 'hi'), explainError(error, 'en')));
}

/** Ask again after a failure; slow down on the second, hand over to staff and typing on the third (§6, T14). */
function retryField(state, reason) {
  const attempts = state.attempts + 1;
  const next = { ...state, step: 'ask', pending: null, attempts };
  if (attempts >= MAX_ATTEMPTS) {
    const handOff = join(reason, P.staff);
    return withTurn({ ...next, typedOpen: true, notice: handOff }, handOff, { listen: false });
  }
  return reask(next, join(reason, attempts === MAX_ATTEMPTS - 1 ? P.slowly : null));
}

/**
 * The next field without a value (so "back" and "change" return to where the user left off), or review. Only
 * fields whose askIf holds for the answers so far: "पता बदला? नहीं" skips the whole address section.
 */
function goNext(state, prefix = null) {
  const next = askableFields(currentForm(state), state.values).find((f) => !(f.id in state.values));
  return next ? enterField(state, next.id, prefix) : enterReview(state, prefix);
}

// ---------------------------------------------------------------------------------------------------------
// Review (PROJECT_CONTEXT §6.7): the whole form on screen, a short summary read out, any field editable.

function enterReview(state, prefix = null) {
  const next = { ...state, phase: 'review', fieldId: null, step: 'ask', pending: null, attempts: 0, silences: 0, notice: null };
  return withTurn(next, join(prefix, P.filled, summaryOf(currentForm(state), state.values), P.reviewHow, P.reviewChange));
}

function reviewCommand(state, command) {
  switch (command.type) {
    case 'change':
      return command.fieldId ? enterField(state, command.fieldId) : reask(state, P.reviewWhat);
    case 'back':
      return enterField(state, askableFields(currentForm(state), state.values).at(-1).id);
    case 'explain':
      return reask(state, P.reviewChange);
    case 'pause':
      return pause(state);
    default:
      return reask(state);
  }
}

function answerReview(state, alternatives) {
  const fields = askableFields(currentForm(state), state.values);
  const command = matchCommand(firstAlt(alternatives), { fields });
  if (command) return reviewCommand(state, command);
  const answer = yesNoOf(alternatives);
  if (answer === 'no') return reask(state, P.reviewWhat);
  if (answer === 'unclear') return reask(state, P.unclear);
  if (answer === 'yes' || saysPrint(alternatives)) return printForm(state);
  // Just the field's name ("मोबाइल नंबर") also means change it.
  const named = alternatives.map((alt) => matchCommand(`${alt} बदलो`, { fields })?.fieldId).find(Boolean);
  if (named) return enterField(state, named);
  return reask(state, P.notUnderstood);
}

/** PRINT (§6.8): the runner calls window.print() first, then says the form is ready. */
function printForm(state) {
  return withTurn({ ...state, phase: 'printed', notice: null, silences: 0 }, join(P.printed, P.afterPrint), { print: true });
}

/** After printing (decision D): print again, or start a new form. Everything is cleared either way soon. */
function answerPrinted(state, alternatives) {
  const command = matchCommand(firstAlt(alternatives));
  if (command) return command.type === 'pause' ? pause(state) : reask(state);
  if (saysPrint(alternatives)) return printForm(state);
  if (alternatives.some((alt) => wordKeys(alt).some((k) => NEW_FORM_WORDS.has(k)))) return finish(state);
  return reask(state, P.notUnderstood);
}

/** Done: clear every answer and go back to the start screen for the next person. */
function finish(state, { silent = false } = {}) {
  const fresh = { ...initialState({ forms: state.forms, seq: state.seq }), lang: state.lang };
  return silent ? { ...fresh, turn: null } : withTurn(fresh, P.thanks, { listen: false });
}

// ---------------------------------------------------------------------------------------------------------
// Global commands (PROJECT_CONTEXT §6.6): spoken, or from the big buttons. Only whole answers count as
// commands (commands.js), so "दोबारा पाँच हज़ार" is still an amount.

function fieldCommand(state, command) {
  const field = currentField(state);
  const fields = askableFields(currentForm(state), state.values);
  switch (command.type) {
    case 'repeat':
      return reask(state);
    case 'explain':
      return reask(state, say(field.help_hi, field.help_en));
    case 'back': {
      const index = fields.findIndex((f) => f.id === field.id);
      return index > 0 ? enterField(state, fields[index - 1].id) : reask(state, P.firstField);
    }
    case 'skip': {
      if (field.required) return reask(state, P.required);
      const skipped = { value: null, display: '', speech: null, text: '', via: 'skip' };
      return goNext({ ...state, values: { ...state.values, [field.id]: skipped }, pending: null }, P.skipped);
    }
    case 'change':
      return command.fieldId ? enterField(state, command.fieldId) : reask(state, P.notUnderstood);
    case 'pause':
      return pause(state);
    default:
      return reask(state);
  }
}

function pause(state) {
  return withTurn({ ...state, paused: true, leaving: false }, P.paused, { listen: false });
}

/**
 * "मदद" (voice or the मदद button), in any step: hand over to the staff. The field's own help is said first,
 * then the staff sentence; the mic closes and the typed box opens (as after a third failure). The mic button
 * carries on by voice.
 */
function handOff(state) {
  if (state.phase === 'idle') return state;
  const field = state.phase === 'field' ? currentField(state) : null;
  const help = field?.help_hi ? say(field.help_hi, field.help_en) : null;
  return withTurn({ ...state, typedOpen: true, notice: P.staff }, join(help, P.staff), { listen: false });
}

/**
 * "नया फ़ॉर्म" (button or voice): back to the start screen. Answers already given are only thrown away after a
 * yes, so a stray tap or a misheard phrase never wipes a half-filled form.
 */
function askLeave(state) {
  if (state.phase === 'idle') return state;
  if (state.phase === 'printed' || !Object.keys(state.values).length) return finish(state);
  return withTurn({ ...state, leaving: true, notice: null }, P.leaveAsk);
}

/** While "start again?" is open: yes leaves, no carries on, anything else asks again. Other actions close it. */
function whileLeaving(state, action) {
  switch (action.type) {
    case 'YES':
      return finish(state);
    case 'NO':
      return reask(state);
    case 'STILL_HERE':
      return state.warned ? withTurn({ ...state, warned: false }, P.leaveAsk) : state;
    case 'ANSWER': {
      const said = (action.alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean);
      if (!said.length) return state;
      const heard = { ...state, heard: scrubSensitive(said[0]).text, silences: 0 };
      const command = matchCommand(said[0]);
      if (command?.type === 'pause') return pause(heard);
      if (command?.type === 'restart') return withTurn(heard, P.leaveAsk);
      const intent = readBackOf(said);
      if (intent === 'yes') return finish(heard);
      if (intent === 'no') return reask(heard);
      return withTurn(heard, join(P.unclear, P.leaveAsk));
    }
    case 'COMMAND':
      return action.command?.type === 'restart' ? withTurn(state, P.leaveAsk) : null;
    default: // handled as usual below
      return null;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Recognition errors (PROJECT_CONTEXT §6 "When things go wrong")

function recognitionError(state, error) {
  const message = error?.message || say('कुछ गड़बड़ हुई।', 'Something went wrong.');
  // After printing, silence is normal: the person is busy signing. Stop listening without a word.
  if (state.phase === 'printed') return withTurn(state, null, { listen: false });
  // Silence (no-speech, or Chrome's own abort): nothing is said. The mic opens again once without a word; after
  // the second silence it stays off, with the mic button and the typed box (and the notice on screen only).
  if (error?.code === 'no-speech') {
    const silences = state.silences + 1;
    if (silences >= MAX_SILENCES) return withTurn({ ...state, silences, typedOpen: true, notice: join(message, P.typeOrTap) }, null, { listen: false });
    return withTurn({ ...state, silences, notice: message }, null);
  }
  if (error?.retry) {
    const silences = state.silences + 1;
    if (silences >= MAX_SILENCES) {
      const stop = join(message, P.typeOrTap);
      return withTurn({ ...state, silences, typedOpen: true, notice: stop }, stop, { listen: false });
    }
    return reask({ ...state, silences }, message);
  }
  // The mic can't work here (blocked, missing, network, unsupported): keep talking, take typed answers. The
  // screen keeps the question and shows the problem with steps to fix it (micError); the mic button retries.
  const micError = { code: error?.code ?? 'unknown', kind: error?.kind ?? 'unknown', message, fix: error?.fix ?? null };
  const next = withTurn({ ...state, micOff: true, typedOpen: true, micError, notice: null }, join(message, P.typeOrTap), { listen: false });
  return { ...next, prompt: state.prompt };
}

// ---------------------------------------------------------------------------------------------------------
// The reducer

const WHILE_PAUSED = new Set(['START', 'RESUME', 'TIMEOUT']);

/** Which timer should run now: { ms, action } or null. Restarted on every turn and every key or tap. */
export function nextTimeout(state) {
  if (state.phase === 'idle') return null;
  if (state.phase === 'printed') return { ms: AFTER_PRINT_MS, action: { type: 'TIMEOUT' } };
  // The person asked us to wait (fetching a passbook, talking to someone): never nag, just clear a forgotten form.
  if (state.paused) return { ms: PAUSED_RESET_MS, action: { type: 'TIMEOUT' } };
  if (state.warned) return { ms: RESET_AFTER_MS - WARN_AFTER_MS, action: { type: 'TIMEOUT' } };
  return { ms: WARN_AFTER_MS, action: { type: 'INACTIVE' } };
}


/** An answer (already free of sensitive numbers), by phase. */
function answer(heard, alternatives, via = 'voice') {
  if (matchCommand(alternatives[0])?.type === 'pause' && heard.phase !== 'idle') return pause(heard);
  if (matchCommand(alternatives[0])?.type === 'restart') return askLeave(heard);
  if (matchCommand(alternatives[0])?.type === 'help') return handOff(heard); // checked before any field extraction
  if (['language', 'consent', 'choose_form'].includes(heard.phase)) return answerOpening(heard, alternatives);
  if (heard.phase === 'field') return answerField(heard, alternatives, via || 'voice');
  if (heard.phase === 'review') return answerReview(heard, alternatives);
  if (heard.phase === 'printed') return answerPrinted(heard, alternatives);
  return heard;
}

/** Ask the person not to say such numbers, in front of whatever comes next (or the same question again). */
function warnNumbers(before, next) {
  if (next.phase === 'idle') return next;
  if (next.turn === before.turn || !next.turn?.say) return reask({ ...next, heard: next.heard }, P.noNumbers);
  return { ...next, notice: join(P.noNumbers, next.notice), turn: { ...next.turn, say: join(P.noNumbers, next.turn.say) } };
}

export function reduce(state, action) {
  if (state.paused && !WHILE_PAUSED.has(action.type)) return state;
  // Anything the person does answers the inactivity warning.
  if (state.warned && !['INACTIVE', 'TIMEOUT', 'STILL_HERE'].includes(action.type)) state = { ...state, warned: false };
  if (state.leaving) {
    const handled = whileLeaving(state, action);
    if (handled) return handled;
    if (!['INACTIVE', 'TIMEOUT', 'RECOG_ERROR', 'LISTEN', 'OPEN_TYPED', 'START', 'NEW_FORM'].includes(action.type)) {
      state = { ...state, leaving: false }; // a tap on something else (वापस, a field, a choice) closes the question
    }
  }
  switch (action.type) {
    case 'START':
      return enterLanguage({
        ...initialState({ forms: state.forms, seq: state.seq }),
        startedAt: action.now ?? Date.now(),
        micOff: action.canListen === false,
        typedOpen: action.canListen === false,
        trap: Array.isArray(action.trap) ? action.trap : [], // read-back check, only when asked for (?trap=…)
      });

    case 'ANSWER': {
      const said = (action.alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean);
      if (!said.length) return state;
      // A sensitive number said out loud is never read, shown, logged or kept: it becomes "•••" on screen and is
      // left out of what is understood, and the person is asked not to say it (keypad entries are the way in).
      const scrubbed = action.via === 'keypad' ? said.map((text) => ({ text, found: false })) : said.map(scrubSensitive);
      const alternatives = scrubbed.map((s) => withoutScrubbed(s.text)).filter(Boolean);
      const next = answer({ ...state, heard: scrubbed[0].text, silences: 0 }, alternatives.length ? alternatives : [''], action.via);
      return scrubbed.some((s) => s.found) ? warnNumbers(state, next) : next;
    }

    case 'NEW_FORM':
      return state.phase === 'idle' ? state : finish(state);

    case 'INACTIVE':
      return state.phase === 'idle' || state.warned ? state : withTurn({ ...state, warned: true }, P.stillThere, { listen: false });

    case 'STILL_HERE':
      if (!state.warned) return state;
      return state.paused ? withTurn({ ...state, warned: false }, P.paused, { listen: false }) : reask({ ...state, warned: false });

    case 'TIMEOUT':
      return state.phase === 'idle' ? state : finish(state, { silent: true });

    case 'RECOG_ERROR':
      return state.phase === 'idle' ? state : recognitionError(state, action.error);

    case 'LISTEN':
      // The mic button: try the mic again (even after it was blocked), without repeating the question.
      return state.phase === 'idle' ? state : withTurn({ ...state, micOff: false, micError: null, silences: 0, notice: null }, null);

    case 'OPEN_TYPED':
      // Typing: close the mic so it doesn't time out and talk over the person typing.
      return state.phase === 'idle' ? state : withTurn({ ...state, typedOpen: true }, null, { listen: false });

    case 'SET_LANG':
      return state.phase === 'language' ? enterConsent({ ...state, lang: action.lang === 'en' ? 'en' : 'hi' }) : state;

    case 'YES':
      if (state.phase === 'consent') return enterChooseForm(state);
      if (state.phase === 'field' && state.step === 'confirm') return acceptPending(state);
      return state;

    case 'NO':
      if (state.phase === 'consent') return decline(state);
      if (state.phase === 'field' && state.step === 'confirm') return rejectPending(state);
      return state;

    case 'COMMAND':
      // The big buttons: वापस, दोबारा, मदद, छोड़ें, रुकें.
      if (action.command?.type === 'pause' && state.phase !== 'idle') return pause(state);
      if (action.command?.type === 'restart') return askLeave(state);
      if (action.command?.type === 'help') return handOff(state);
      if (state.phase === 'field') return fieldCommand(state, action.command);
      if (state.phase === 'review') return reviewCommand(state, action.command);
      if (state.phase !== 'idle') return reask(state);
      return state;

    case 'EDIT':
      // Tapping a field on the form preview.
      return ['field', 'review'].includes(state.phase) && action.fieldId ? enterField(state, action.fieldId) : state;

    case 'RESUME':
      return state.paused ? reask({ ...state, paused: false, silences: 0 }) : state;

    case 'PRINT':
      return ['review', 'printed'].includes(state.phase) ? printForm(state) : state;

    case 'CHOOSE_FORM':
      return state.phase === 'choose_form' ? chooseForm(state, action.formId) : state;

    default:
      return state;
  }
}
