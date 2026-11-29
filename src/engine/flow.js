// The Bol-Form state machine (PROJECT_CONTEXT §6) as one pure reducer. Real voice, typed answers, big buttons
// and demo mode all dispatch the same actions; nothing here touches the browser.
//
// Every transition that needs the user sets a new `turn`:
//   { id, say: { hi, en } | null, listen, recogLang, print }
// The effect runner (runner.js) speaks say[state.lang], then (if listen) opens the mic once and dispatches
// what it heard. A new turn id always cancels whatever the previous turn was still doing.
//
// Phases: idle → language → consent → choose_form → field (ask ⇄ confirm)* → review → printed → idle

import { matchChoice } from '../lib/validators.js';
import { classifyYesNo, matchCommand } from '../lib/commands.js';
import { askableFields, getForm } from '../forms/index.js';

export const LANGUAGES = [
  { id: 'hi', label_hi: 'हिंदी', label_en: 'Hindi', synonyms: ['हिन्दी', 'hindi'] },
  { id: 'en', label_hi: 'इंग्लिश', label_en: 'English', synonyms: ['अंग्रेज़ी', 'अंग्रेजी', 'angrezi', 'english'] },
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
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')}, ${or} ${items.at(-1)}`;
};

export const P = {
  language: say('हिंदी या इंग्लिश? Hindi or English?'),
  consent: say(
    'आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है, कुछ भी सेव नहीं होगा। आगे बढ़ें?',
    'Your details are only used to fill the form, nothing is saved. Shall we continue?',
  ),
  bye: say('ठीक है, धन्यवाद। नमस्ते।', 'All right, thank you. Goodbye.'),
  chooseForm: (forms) =>
    say(
      `कौनसा फ़ॉर्म भरना है? बोलिए, ${listOf(forms.map((f) => f.choice.label_hi), 'hi')}।`,
      `Which form do you want to fill? Say ${listOf(forms.map((f) => f.choice.label_en), 'en')}.`,
    ),
  sayYesNo: say('कृपया हाँ या नहीं बोलिए।', 'Please say yes or no.'),
  notUnderstood: say('माफ़ कीजिए, समझ नहीं आया।', "Sorry, I didn't understand."),
};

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
    attempts: 0, // failed answers on the current field (invalid, or "no" to the read-back)
    silences: 0, // no-speech results in a row
    typedOpen: false, // the typed answer box is open
    micOff: false, // recognition can't work here (blocked, unsupported, network): keep talking, stop listening
    heard: null, // the last thing heard or typed, for the screen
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

const firstAlt = (alternatives) => String(alternatives?.[0] ?? '').trim();

/** The first alternative that reads as yes or no (Chrome's order; never confidence). */
export function yesNoOf(alternatives) {
  for (const alt of alternatives || []) {
    const answer = classifyYesNo(alt);
    if (answer) return answer;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Opening: language, consent, form choice (decision C: language first, so consent is in the chosen language)

function enterLanguage(state, prefix = null) {
  return withTurn({ ...state, phase: 'language' }, join(prefix, P.language));
}

function enterConsent(state, prefix = null) {
  return withTurn({ ...state, phase: 'consent' }, join(prefix, P.consent));
}

function enterChooseForm(state, prefix = null) {
  return withTurn({ ...state, phase: 'choose_form' }, join(prefix, P.chooseForm(state.forms)));
}

function chooseForm(state, formId) {
  const form = getForm(state.forms, formId);
  if (!form) return enterChooseForm(state, P.notUnderstood);
  const first = askableFields(form)[0];
  return enterField({ ...state, formId, values: {} }, first.id);
}

/** Ask a field's question from scratch. */
function enterField(state, fieldId, prefix = null) {
  const next = { ...state, phase: 'field', fieldId, step: 'ask', pending: null, attempts: 0, silences: 0, typedOpen: state.micOff };
  const field = currentField(next);
  return withTurn(next, join(prefix, say(field.question_hi, field.question_en)), { listen: field.type !== 'keypad' });
}

/** Say the current phase's question again (after silence, "repeat", an unclear answer…). */
export function reask(state, prefix = null) {
  switch (state.phase) {
    case 'language':
      return enterLanguage(state, prefix);
    case 'consent':
      return enterConsent(state, prefix);
    case 'choose_form':
      return enterChooseForm(state, prefix);
    case 'field': {
      const field = currentField(state);
      return withTurn(state, join(prefix, say(field.question_hi, field.question_en)), { listen: field.type !== 'keypad' });
    }
    default:
      return state;
  }
}

function answerOpening(state, alternatives) {
  const text = firstAlt(alternatives);
  const command = matchCommand(text);
  if (command && ['repeat', 'help', 'back'].includes(command.type)) return reask(state);

  if (state.phase === 'language') {
    const lang = alternatives.map((alt) => matchChoice(alt, LANGUAGES)).find(Boolean)?.id;
    return lang ? enterConsent({ ...state, lang }) : reask(state, P.notUnderstood);
  }
  if (state.phase === 'consent') {
    const answer = yesNoOf(alternatives);
    if (answer === 'yes') return enterChooseForm(state);
    if (answer === 'no') return decline(state);
    return reask(state, P.sayYesNo);
  }
  // choose_form
  const choices = state.forms.map((f) => ({ id: f.id, ...f.choice }));
  const picked = alternatives.map((alt) => matchChoice(alt, choices)).find(Boolean);
  if (picked) return chooseForm(state, picked.id);
  if (state.forms.length === 1 && yesNoOf(alternatives) === 'yes') return chooseForm(state, state.forms[0].id);
  return reask(state, P.notUnderstood);
}

/** "No" to consent: say goodbye and go back to the start screen with nothing kept. */
function decline(state) {
  const fresh = initialState({ forms: state.forms, seq: state.seq });
  return withTurn({ ...fresh, lang: state.lang }, P.bye, { listen: false });
}

// ---------------------------------------------------------------------------------------------------------
// The reducer

export function reduce(state, action) {
  switch (action.type) {
    case 'START':
      return enterLanguage({
        ...initialState({ forms: state.forms, seq: state.seq }),
        startedAt: action.now ?? Date.now(),
        micOff: action.canListen === false,
        typedOpen: action.canListen === false,
      });

    case 'ANSWER': {
      const alternatives = (action.alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean);
      if (!alternatives.length) return state;
      const heard = { ...state, heard: alternatives[0], silences: 0 };
      if (['language', 'consent', 'choose_form'].includes(state.phase)) return answerOpening(heard, alternatives);
      return state;
    }

    case 'SET_LANG':
      return state.phase === 'language' ? enterConsent({ ...state, lang: action.lang === 'en' ? 'en' : 'hi' }) : state;

    case 'YES':
      if (state.phase === 'consent') return enterChooseForm(state);
      return state;

    case 'NO':
      if (state.phase === 'consent') return decline(state);
      return state;

    case 'CHOOSE_FORM':
      return state.phase === 'choose_form' ? chooseForm(state, action.formId) : state;

    default:
      return state;
  }
}
