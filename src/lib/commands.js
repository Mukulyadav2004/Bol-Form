// Yes/no answers, choices among options, and global voice commands (PROJECT_CONTEXT §6). Pure functions, no
// browser APIs. Answers are matched by intent and keywords in any order, never as exact phrases: the
// button says "हाँ", but people say "आगे बढ़े और हाँ", "हां जी", "ok चलो".

import { wordKeys, keyTable } from './text.js';

const set = (words) => new Set(wordKeys(words));

// ---------------------------------------------------------------------------------------------------------
// Normalising. wordKey() already removes punctuation and folds spellings (हाँ/हां, ँ→ं, nukta, ॉ). On top of
// that, each word is mapped to one canonical token, so the rules below need one spelling per word: Hindi,
// Hinglish, English, and English as Chrome hi-IN writes it in Devanagari (यस, ओके, नो).

const CANONICAL = keyTable({
  'हाँ हा हान haan haa han ha hanji हांजी': 'हाँ',
  'yes yeah yep yup यस येस': 'yes',
  'ok okay okey ओके ओकै ओक': 'ok',
  'ठीक theek thik thek': 'ठीक',
  'सही sahi sahee': 'सही',
  'जी ji jee': 'जी',
  'चलो चलिए चलिये चलें chalo chaliye': 'चलो',
  'आगे aage': 'आगे',
  'नहीं नही नहि nahi nahin nahee nai नइ': 'नहीं',
  'ना na naa': 'ना',
  'मत mat': 'मत',
  'गलत galat ghalat wrong incorrect रॉन्ग': 'गलत',
  'no नो nope': 'no',
});
// आगे बढ़ें / बढ़ो / बढ़िए / बढ़े / बढ़ते: any form of बढ़ना ("go ahead").
const STEMS = [[/^बढ/, 'बढ़']];

/** The canonical tokens of an answer, in order: "हां जी, आगे बढ़ें!" -> ['हाँ', 'जी', 'आगे', 'बढ़']. */
export function answerTokens(text) {
  return wordKeys(text).map((key) => CANONICAL.get(key) ?? STEMS.find(([re]) => re.test(key))?.[1] ?? key);
}

// ---------------------------------------------------------------------------------------------------------
// Yes / no. Rules, in order:
//   - A trailing ना/न after a yes word is a tag question, not a no: "सही है ना" = "it's right, isn't it?"
//   - "गलत नहीं" / "not wrong" (a double negative) is unclear: ask again.
//   - A clear yes (हाँ, yes) together with a negation ("हाँ नहीं") contradicts itself: ask again.
//   - Any negation is a no: "जी नहीं", "मत बढ़ो", "नहीं मत बढ़ो", "ठीक नहीं", "हाँ, गलत है".
//   - Otherwise any yes word is a yes: "आगे बढ़े और हाँ", "हां जी", "ok चलो", "सही है".
//   - Neither: ask again, with the buttons.

const NEGATIONS = new Set(['नहीं', 'ना', 'न', 'मत', 'गलत', 'no', 'not']);
const CLEAR_YES = new Set(['हाँ', 'yes']);
const YES_WORDS = new Set([
  ...CLEAR_YES, 'जी', 'सही', 'ठीक', 'ok', 'आगे', 'चलो', 'बढ़',
  ...wordKeys('correct right sure बिल्कुल बिलकुल ज़रूर करेक्ट राइट'),
]);
const TAGS = new Set(['ना', 'न']);
const doubleNegative = (tokens) =>
  tokens.some((t, i) => (t === 'गलत' && ['नहीं', 'ना', 'न'].includes(tokens[i + 1])) || (t === 'not' && tokens[i + 1] === 'गलत'));

/**
 * 'yes' | 'no' | 'unclear' | null.
 *   unclear  yes/no words that contradict each other ("हाँ नहीं", "गलत नहीं"): ask again
 *   null     no yes/no words at all: not a yes/no answer (in a read-back it may be the corrected value)
 */
export function yesNoIntent(text) {
  let tokens = answerTokens(text);
  if (!tokens.length) return null;

  const isNegation = (t) => NEGATIONS.has(t);
  while (tokens.length > 1 && TAGS.has(tokens.at(-1)) && tokens.slice(0, -1).some((t) => YES_WORDS.has(t)) && !tokens.slice(0, -1).some(isNegation)) {
    tokens = tokens.slice(0, -1);
  }

  if (doubleNegative(tokens)) return 'unclear';
  const negated = tokens.some(isNegation);
  if (negated && tokens.some((t) => CLEAR_YES.has(t)) && !tokens.includes('गलत')) return 'unclear';
  if (negated) return 'no';
  if (tokens.some((t) => YES_WORDS.has(t))) return 'yes';
  return null;
}

/** 'yes' | 'no' | null (not a yes/no answer, or contradictory: ask again). */
export function classifyYesNo(text) {
  const intent = yesNoIntent(text);
  return intent === 'unclear' ? null : intent;
}

// ---------------------------------------------------------------------------------------------------------
// The answer to a read-back ("आपने कहा: सीता देवी। सही है?"). Stricter than a yes/no question: what is kept
// on the form rests on it, so only clear yes or no words count (owner rule, 8 Dec).
//   - Hedging or not knowing is not an answer: "शायद सही है", "लगता है", "पता नहीं", "याद नहीं" -> unclear
//   - Not having heard is not an answer: "क्या बोले?", "सुनाई नहीं दिया" -> unclear (the read-back is repeated)
//   - A bare "जी" (or "जी जी") only acknowledges: it needs a yes word with it ("जी हाँ", "जी सही है")
//   - Only acknowledgement sounds ("अच्छा", "हम्म", "उम्म") -> unclear, never a corrected value

const HEDGES = set('शायद लगता लगती लगे होगा होगी shayad maybe probably perhaps guess');
const DONT_KNOW = [['पता', 'नहीं'], ['नहीं', 'पता'], ['मालूम', 'नहीं'], ['नहीं', 'मालूम'], ['याद', 'नहीं'], ['नहीं', 'याद'], ['don\'t', 'know'], ['dont', 'know']]
  .map((pair) => pair.map((w) => answerTokens(w)[0]));
const NOT_HEARD = set('क्या सुनाई समझ समझा समझी फिर दोबारा what pardon again repeat');
/** Sounds that only acknowledge or hesitate: never a yes, never a value. */
export const ACKNOWLEDGEMENTS = set('जी अच्छा अच्छा achha acha accha हम्म हम हमम hmm hm hmmm उम्म उम umm um अं आं ओह oh अरे अहा हूँ हुं');

const hasPair = (tokens, [a, b]) => tokens.some((t, i) => t === a && tokens[i + 1] === b);

/** 'yes' | 'no' | 'unclear' | null (no yes/no words: maybe the corrected value itself). */
export function readBackIntent(text) {
  const tokens = answerTokens(text);
  if (!tokens.length) return null;
  if (tokens.some((t) => HEDGES.has(t)) || DONT_KNOW.some((pair) => hasPair(tokens, pair))) return 'unclear';
  if (tokens.some((t) => NOT_HEARD.has(t))) return 'unclear';
  const intent = yesNoIntent(text);
  if (intent === 'yes' && !tokens.some((t) => t !== 'जी' && YES_WORDS.has(t))) return 'unclear';
  if (intent === null && tokens.every((t) => ACKNOWLEDGEMENTS.has(t))) return 'unclear';
  return intent;
}

// "Has your address or mobile changed?" can be answered "only the mobile": "मोबाइल बदला है, पता वही",
// "पता नहीं बदला पर नंबर नया है", "नया नंबर है". Each clause is read for what it is about (mobile, address)
// and what it says about it (changed, same); a clause with only "…भी" carries the last one over.
const MOBILE_WORDS = set('मोबाइल मोबाईल फ़ोन फोन नंबर नम्बर सिम mobile phone number sim contact कांटेक्ट');
const ADDRESS_WORDS = set('पता पते घर मकान जगह address house ghar');
const CHANGE_WORDS = set('बदला बदली बदले बदल बदलवाया बदलाव नया नई नए changed change new चेंज शिफ्ट shift shifted');
const SAME_WORDS = set('वही वहीं वोही पुराना पुरानी पुराने same old');
const ALSO_WORDS = set('भी also too');
const CLAUSE_BREAK = set('और पर लेकिन मगर किंतु बस and but');

/** 'mobile' when only the mobile number changed (the address did not, or wasn't mentioned); otherwise null. */
export function classifyChange(text) {
  return changeAnswer(text) === 'mobile' ? 'mobile' : null;
}

/**
 * The answer to "क्या आपका पता या मोबाइल नंबर बदला है?" read from what changed:
 *   'yes'     the address changed ("पता बदला है", "घर बदल लिया", "हाँ बदला"), or something changed, unnamed
 *   'mobile'  only the mobile number changed
 *   'no'      nothing changed ("नहीं बदला", "पता वही है")
 *   null      no change words at all: read it as a plain yes/no
 */
export function changeAnswer(text) {
  const clauses = [];
  for (const part of String(text ?? '').split(/[,।.;!?]+/)) {
    let clause = [];
    for (const t of answerTokens(part)) {
      if (CLAUSE_BREAK.has(t)) {
        if (clause.length) clauses.push(clause);
        clause = [];
      } else clause.push(t);
    }
    if (clause.length) clauses.push(clause);
  }
  const state = { mobile: null, address: null, unnamed: null };
  const carried = { mobile: false, address: false };
  let last = null;
  for (const clause of clauses) {
    // "घर नंबर", "मकान नंबर" is about the house, not the phone.
    const mobile = clause.some((t, i) => MOBILE_WORDS.has(t) && !(['नंबर', 'नम्बर', 'number'].includes(t) && ADDRESS_WORDS.has(clause[i - 1])));
    const address = clause.some((t) => ADDRESS_WORDS.has(t));
    const negated = clause.some((t) => NEGATIONS.has(t) || CHOICE_NEGATIONS.has(t));
    const changes = clause.some((t) => CHANGE_WORDS.has(t));
    let said = null;
    if (clause.some((t) => SAME_WORDS.has(t)) || (negated && changes)) said = 'same';
    else if (changes) said = 'changed';
    else if (clause.some((t) => ALSO_WORDS.has(t))) said = last;
    if (said) last = said;
    if (!said) {
      // "पता और मोबाइल दोनों वही हैं": a subject with no verb of its own shares the next clause's.
      carried.mobile ||= mobile;
      carried.address ||= address;
      continue;
    }
    const aboutMobile = mobile || carried.mobile;
    const aboutAddress = address || carried.address;
    carried.mobile = carried.address = false;
    if (aboutMobile) state.mobile = said;
    if (aboutAddress) state.address = said;
    if (!aboutMobile && !aboutAddress) state.unnamed = said;
  }
  if (state.mobile === 'changed' && state.address !== 'changed') return 'mobile';
  if (state.address === 'changed' || (state.unnamed === 'changed' && state.mobile !== 'same')) return 'yes';
  if (state.unnamed === 'same' || (state.address === 'same' && state.mobile === 'same')) return 'no';
  // "पता नहीं बदला" alone: read as a plain yes / no, as before.
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Choosing one option (the language, the form, gender, nominee relation…). Options come from the schema:
//   { id, label_hi, label_en, keywords: [...] }   keywords: Hindi, Hinglish, English, Devanagari English
// Each option scores a point for every label or keyword heard as whole words, anywhere in the answer.
// An ordinal ("पहला वाला", "दूसरा", "first", "2") also counts for that option, but less than any keyword, so
// "निकासी पर्ची भर दो" is withdrawal and not option two. The single highest score wins; nothing, or a tie, asks again.

const ORDINALS = keyTable({
  'पहला पहली पहले एक first one 1 वन फर्स्ट': 1,
  'दूसरा दूसरी दूसरे दो second two 2 टू सेकंड': 2,
  'तीसरा तीसरी तीसरे तीन third three 3 थ्री थर्ड': 3,
  'चौथा चौथी चौथे चार fourth four 4 फोर': 4,
});
// In Hindi, "भर दो" / "कर दो" / "खोल दो" uses "दो" as the auxiliary verb "give/do", not the number 2.
const DO_VERBS = set('भर कर दे खोल बना लिख लगा डाल बता निकाल');
const KEYWORD_POINTS = 10;
const ORDINAL_POINTS = 1;
// An option may also list `patterns` (regular expressions, matched case-insensitively on the raw answer)
// for words that Chrome spells many ways, like KYC: केवाईसी, के वायसी, k.y.c, rekyc. A pattern hit decides
// the choice outright, above any number of keywords for another option.
const PATTERN_POINTS = 1000;
const compiled = new Map();
const patternOf = (source) => {
  if (!compiled.has(source)) compiled.set(source, new RegExp(source, 'iu'));
  return compiled.get(source);
};

const containsPhrase = (heard, phrase) => {
  for (let i = 0; i + phrase.length <= heard.length; i++) if (phrase.every((k, j) => heard[i + j] === k)) return true;
  return false;
};

/** Every label and keyword of an option, as key lists, once each. */
function optionPhrases(option) {
  const phrases = [option.label_hi, option.label_en, ...(option.keywords || [])].filter(Boolean).map((p) => wordKeys(p));
  const seen = new Set();
  return phrases.filter((p) => p.length && !seen.has(p.join(' ')) && seen.add(p.join(' ')));
}

/** How well the answer fits each option: keyword hits, plus a little for an ordinal. */
export function scoreOptions(text, options) {
  const heard = wordKeys(text);
  const ordinals = new Set(
    heard.map((k, i) => (k === 'दो' && DO_VERBS.has(heard[i - 1]) ? null : ORDINALS.get(k))).filter(Boolean),
  );
  return options.map((option, i) => {
    const hits = optionPhrases(option).filter((p) => containsPhrase(heard, p)).length;
    const pattern = (option.patterns || []).some((source) => patternOf(source).test(text.normalize('NFC')));
    return (pattern ? PATTERN_POINTS : 0) + hits * KEYWORD_POINTS + (ordinals.has(i + 1) ? ORDINAL_POINTS : 0);
  });
}

// Negation inside a choice: "आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है" is the voter ID.
// The answer is split into clauses (punctuation, हाँ, लेकिन, पर, मगर, और, बल्कि, but, and). In a clause, a negation
// rules out every option mentioned before it ("आधार तो ना है"), and one said straight after it ("ना आधार, ना पैन").
// तो / भी are not clause breaks: the negation comes after them.
const CHOICE_NEGATIONS = set('नहीं नही नहि नाहीं नाही ना न नी नइ कोनी कोन्नी मत not no nahi nahin na');
const CHOICE_BREAKS = set('हाँ हां हा लेकिन पर मगर किंतु परंतु बल्कि और but and yes haan');

/**
 * { mentioned, negated }: Sets of the option ids heard in the answer, and of those said with a negation.
 * An option is in `negated` if any of its mentions is negated.
 */
export function negatedOptions(text, options) {
  const mentioned = new Set();
  const negated = new Set();
  const negatedHits = new Set();
  const positiveHits = new Set();
  const phrases = options.map(optionPhrases);
  for (const part of String(text ?? '').split(/[,।.;!?]+/)) {
    const keys = wordKeys(part);
    let clause = [];
    const clauses = [];
    for (const k of keys) {
      if (CHOICE_BREAKS.has(k)) {
        if (clause.length) clauses.push(clause);
        clause = [];
      } else clause.push(k);
    }
    if (clause.length) clauses.push(clause);
    for (const words of clauses) {
      // Where each option is mentioned: [start, end) of every phrase hit.
      const hits = [];
      options.forEach((option, n) => {
        for (const p of phrases[n]) {
          for (let i = 0; i + p.length <= words.length; i++) {
            if (p.every((k, j) => words[i + j] === k)) hits.push({ id: option.id, start: i, end: i + p.length });
          }
        }
      });
      const negations = words.map((k, i) => (CHOICE_NEGATIONS.has(k) ? i : -1)).filter((i) => i >= 0);
      let from = 0;
      const no = new Set();
      for (const at of negations) {
        for (const hit of hits) if (hit.start >= from && hit.end <= at) no.add(hit);
        for (const hit of hits) if (hit.start === at + 1) no.add(hit);
        from = at + 1;
      }
      for (const hit of hits) (no.has(hit) ? negatedHits : positiveHits).add(hit.id);
    }
  }
  for (const id of new Set([...negatedHits, ...positiveHits])) mentioned.add(id);
  // "दुकान नहीं, खेती" are both self-employed: an option also said without a negation still counts.
  for (const id of negatedHits) if (!positiveHits.has(id)) negated.add(id);
  return { mentioned, negated };
}

/** The option the answer picks, or null (nothing matched, or a tie: ask again rather than guess). */
export function matchChoice(text, options) {
  const scores = scoreOptions(text, options);
  const best = Math.max(0, ...scores);
  if (best === 0) return null;
  const winners = options.filter((_, i) => scores[i] === best);
  return winners.length === 1 ? winners[0] : null;
}

// ---------------------------------------------------------------------------------------------------------
// Global commands. A command only counts when the whole answer is the command (allowing polite words and
// verbs such as बोलिए/जाओ/please), so "दोबारा पाँच हज़ार" is an amount, not "repeat".

const COMMAND_FILLERS = set('बोलो बोलिए बोलिये कहो कहिए करो करिए करें करना जाओ जाइए चलो चलिए please कृपया जी है ना sir madam भाई प्लीज़ आप आपने');

const COMMANDS = [
  ['back', ['वापस', 'पीछे', 'पिछला', 'पिछला सवाल', 'back', 'go back', 'previous', 'बैक']],
  ['repeat', ['दोबारा', 'दुबारा', 'फिर से', 'एक बार और', 'एक बार फिर', 'repeat', 'again', 'once more', 'रिपीट', 'क्या', 'what', 'sorry', 'सॉरी',
    'क्या बोला', 'क्या बोले', 'क्या कहा', 'what did you say', 'दोहराओ', 'दोहराइए', 'दोहराइये', 'दोहराना', 'दोहरा दो', 'दोहरा दीजिए',
    'फिर से बोलो', 'फिर से कहो', 'say again', 'say that again']],
  ['skip', ['छोड़ो', 'छोड़ दो', 'छोड़िए', 'छोड़ दीजिए', 'स्किप', 'skip']],
  // मदद: hand over to the staff (and the typed box). "समझ नहीं आया": explain the question instead.
  ['help', ['मदद', 'मदद चाहिए', 'मदद कीजिए', 'मदद करो', 'सहायता', 'सहायता चाहिए', 'help', 'हेल्प', 'help me', 'need help', 'स्टाफ़ बुलाओ', 'किसी को बुलाओ']],
  ['explain', ['समझ नहीं आया', 'समझ नहीं आ रहा', 'समझ में नहीं आया', 'समझाइए', 'समझाओ', "didn't understand"]],
  ['pause', ['रुको', 'रुकिए', 'रुक जाओ', 'ठहरो', 'ठहरिए', 'stop', 'wait', 'pause', 'स्टॉप', 'वेट', 'एक मिनट', 'one minute']],
  ['restart', ['नया फ़ॉर्म', 'नया फॉर्म', 'नया फार्म', 'शुरू से', 'फिर से शुरू', 'दोबारा शुरू', 'नए सिरे से', 'start again', 'start over',
    'new form', 'restart']],
].map(([type, list]) => [type, list.map((phrase) => wordKeys(phrase).filter((k) => !COMMAND_FILLERS.has(k)))]);

const CHANGE_VERBS = set('बदलो बदलिए बदलिये बदलना बदल बदलें change चेंज edit एडिट सुधारो सुधारिए');
const POSSESSIVES = set('का की के मेरा मेरी मेरे अपना अपनी my the वाला वाली');

const MAX_COMMAND_WORDS = 8;
const sameKeys = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
const containsKeys = (haystack, needle) => {
  for (let i = 0; i + needle.length <= haystack.length; i++) if (needle.every((k, j) => haystack[i + j] === k)) return true;
  return false;
};

/** A field's label and aliases as key lists, without possessives ("नॉमिनी का नाम" -> नॉमिनी नाम), like the answer. */
function fieldPhrases(field) {
  return [field.label_hi, field.label_en, ...(field.aliases || [])]
    .filter(Boolean)
    .map((p) => wordKeys(p).filter((k) => !POSSESSIVES.has(k)))
    .filter((p) => p.length);
}

/**
 * Which field does "<field> बदलो" name? An exact phrase first; otherwise the field with the longest phrase
 * inside the answer, so "नॉमिनी का नाम" is the nominee's name and not the name. A tie names no field.
 */
function findField(keys, fields) {
  const exact = fields.filter((f) => fieldPhrases(f).some((p) => sameKeys(p, keys)));
  if (exact.length === 1) return exact[0].id;
  const longest = fields.map((f) => Math.max(0, ...fieldPhrases(f).filter((p) => containsKeys(keys, p)).map((p) => p.length)));
  const best = Math.max(0, ...longest);
  if (!best) return null;
  const winners = fields.filter((_, i) => longest[i] === best);
  return winners.length === 1 ? winners[0].id : null;
}

/**
 * Returns { type: 'back' | 'repeat' | 'skip' | 'help' | 'explain' | 'pause' | 'restart' } or { type: 'change', fieldId } (fieldId is
 * null when the field couldn't be identified), or null when the answer isn't a command.
 * `fields` are the current form's fields (id, label_hi, label_en, aliases).
 */
export function matchCommand(text, { fields = [] } = {}) {
  const all = wordKeys(text);
  if (!all.length || all.length > MAX_COMMAND_WORDS) return null;
  const keys = all.filter((k) => !COMMAND_FILLERS.has(k));
  if (!keys.length) return null;

  if (keys.some((k) => CHANGE_VERBS.has(k))) {
    const rest = keys.filter((k) => !CHANGE_VERBS.has(k) && !POSSESSIVES.has(k));
    return { type: 'change', fieldId: rest.length ? findField(rest, fields) : null };
  }

  for (const [type, phrases] of COMMANDS) {
    if (phrases.some((p) => sameKeys(p, keys))) return { type };
  }
  return null;
}
