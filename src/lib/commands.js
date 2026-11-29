// Yes/no answers and global voice commands (PROJECT_CONTEXT §6). Pure functions, no browser APIs.
// All matching is on wordKey()s, so हाँ/हां, छोड़ो/छोडो etc. are the same word.

import { wordKeys } from './text.js';

const set = (words) => new Set(wordKeys(words));

// ---------------------------------------------------------------------------------------------------------
// Yes / no
//
// PROJECT_CONTEXT §7 lexicon, plus English words that Chrome hi-IN writes in Devanagari (यस, नो, ओके).
// Rules, in order:
//   - A trailing ना/न after a positive word is a tag question, not a no: "सही है ना" = "it's right, isn't it?"
//   - "गलत नहीं" (not wrong) and "हाँ नहीं" contradict themselves: return null so the flow asks again.
//   - Anything with गलत/wrong is a no ("हाँ, गलत है").
//   - Any negation is a no: "जी नहीं", "ठीक नहीं", "not correct". जी is politeness, not agreement.
//   - Otherwise a yes word means yes; nothing recognisable means null.

const NEGATORS = set('नहीं नही ना न no not nahi nahin nai na nope नो नॉट');
const WRONG = set('गलत galat wrong incorrect रॉन्ग');
const AFFIRM = set('हाँ हा yes haan han ha yeah yep yup यस');
const POSITIVE = set('सही ठीक correct right ok okay ओके बिल्कुल बिलकुल ज़रूर sure sahi theek thik करेक्ट राइट');
const POLITE = set('जी ji');
const TAGS = set('ना न na');

/** 'yes' | 'no' | null (not a yes/no answer, or contradictory: ask again). */
export function classifyYesNo(text) {
  let keys = wordKeys(text);
  if (!keys.length) return null;

  const isNegative = (k) => NEGATORS.has(k) || WRONG.has(k);
  const isPositive = (k) => AFFIRM.has(k) || POSITIVE.has(k) || POLITE.has(k);
  while (keys.length > 1 && TAGS.has(keys.at(-1)) && keys.slice(0, -1).some(isPositive) && !keys.slice(0, -1).some(isNegative)) {
    keys = keys.slice(0, -1);
  }

  const negated = keys.some((k) => NEGATORS.has(k));
  const wrong = keys.some((k) => WRONG.has(k));
  const affirmed = keys.some((k) => AFFIRM.has(k));

  if (wrong && negated) return null;
  if (wrong) return 'no';
  if (negated && affirmed) return null;
  if (negated) return 'no';
  if (keys.some(isPositive)) return 'yes';
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Global commands. A command only counts when the whole answer is the command (allowing polite words and
// verbs such as बोलिए/जाओ/please), so "दोबारा पाँच हज़ार" is an amount, not "repeat".

const COMMAND_FILLERS = set('बोलो बोलिए बोलिये कहो कहिए करो करिए करें करना जाओ जाइए चलो चलिए please कृपया जी है ना sir madam भाई प्लीज़ आप आपने');

const COMMANDS = [
  ['back', ['वापस', 'पीछे', 'पिछला', 'पिछला सवाल', 'back', 'go back', 'previous', 'बैक']],
  ['repeat', ['दोबारा', 'दुबारा', 'फिर से', 'एक बार और', 'repeat', 'again', 'once more', 'रिपीट', 'क्या', 'what', 'sorry', 'सॉरी',
    'क्या बोला', 'क्या बोले', 'क्या कहा', 'what did you say']],
  ['skip', ['छोड़ो', 'छोड़ दो', 'छोड़िए', 'छोड़ दीजिए', 'स्किप', 'skip']],
  ['help', ['मदद', 'सहायता', 'help', 'हेल्प', 'समझ नहीं आया', 'समझ नहीं आ रहा', 'समझ में नहीं आया']],
  ['pause', ['रुको', 'रुकिए', 'रुक जाओ', 'ठहरो', 'ठहरिए', 'stop', 'wait', 'pause', 'स्टॉप', 'वेट', 'एक मिनट', 'one minute']],
].map(([type, list]) => [type, list.map((phrase) => wordKeys(phrase).filter((k) => !COMMAND_FILLERS.has(k)))]);

const CHANGE_VERBS = set('बदलो बदलिए बदलिये बदलना बदल बदलें change चेंज edit एडिट सुधारो सुधारिए');
const POSSESSIVES = set('का की के मेरा मेरी मेरे अपना अपनी my the वाला वाली');

const MAX_COMMAND_WORDS = 8;
const sameKeys = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);
const containsKeys = (haystack, needle) => {
  for (let i = 0; i + needle.length <= haystack.length; i++) if (needle.every((k, j) => haystack[i + j] === k)) return true;
  return false;
};

function fieldPhrases(field) {
  return [field.label_hi, field.label_en, ...(field.aliases || [])].filter(Boolean).map((p) => wordKeys(p));
}

/** Which field does "<field> बदलो" name? Exact phrase first, then a single field whose alias is contained. */
function findField(keys, fields) {
  const exact = fields.filter((f) => fieldPhrases(f).some((p) => sameKeys(p, keys)));
  if (exact.length === 1) return exact[0].id;
  const partial = fields.filter((f) => fieldPhrases(f).some((p) => p.length && containsKeys(keys, p)));
  return partial.length === 1 ? partial[0].id : null;
}

/**
 * Returns { type: 'back' | 'repeat' | 'skip' | 'help' | 'pause' } or { type: 'change', fieldId } (fieldId is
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
