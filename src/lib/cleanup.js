// Cleaning a free-text answer before it is transliterated: one function for every free-text field (names,
// places, addresses, "something else" choices). Pure, no browser APIs. Words are matched by key (wordKey folds
// spellings); the words that are kept keep their original spelling.
//
// For every kind:
//   - a scrubbed number ("•••", src/lib/privacy.js) is dropped
//   - leading politeness and hesitation: "हाँ जी", "अच्छा", "अरे", "देखो साहब", "लिख लो", "बेटा"
//   - self-repairs keep what comes after the repair: "सीता, सॉरी, सीता देवी", "मोहन लाल, मतलब मोहन लाल वर्मा"
//   - restarts keep the last try: "हरि… हरिशंकर… हरिशंकर प्रसाद", "ओम, ओम प्रकाश", "गीता बाई, गीता बाई"
//   - trailing "है", "जी", "हूँ"
// For a name (kind 'name'), also:
//   - "I don't know" or "I won't say it" leaves nothing: "पता नहीं", "याद नहीं आ रहा", "नाम नहीं लेते"
//   - "X नहीं Y" keeps Y: "सरोजिनी कुमारी नहीं सरोजिनी देवी", "नहीं जी, कमला देवी"
//   - carrier phrases: "मेरा नाम (तो) … है", "नाम मेरा …", "माय नेम इज़", "मुझे … कहते हैं", and for someone
//     else's name (`someoneElse`) "पिताजी / बाबूजी / पति / घरवाले का नाम (था/है)", "father name है"
//   - titles: श्री, श्रीमती, मिस्टर, डॉक्टर, स्वर्गीय, स्व., late, मरहूम
//   - the name ends where context starts: "सीता देवी, उम्र सत्तर", "रमेश कुमार, पिता का नाम …", "… गाँव रामपुर से",
//     "… नाम है बेटा पेंशन लेने आई हूँ", "… बोलते हैं मुझे", "Prem Chand Sharma लिख दो"

import { wordKey, wordKeys } from './text.js';
import { SCRUBBED } from './privacy.js';
import { isNumberWord, parseAmount, lastScaleWord } from './numbers.js';

const set = (words) => new Set(wordKeys(words));

const POLITE = set('हाँ हां हा जी हांजी जीहाँ अच्छा अच्छा अरे वो वह देखो देखिए देखिये सुनो सुनिए सुनिये साहब साहिब सर मैडम बेटा बेटी भैया भइया दीदी तो अब हम्म हम उम्म उम अं ओके ok okay haan ji achha are dekho sahab beta हम्मम');
// "लिख लो", "लिख दो": before a name only ("दो" at the start of an address is a house number).
const WRITE = set('लिख लिखो लिखिए लिखिये लिखना लो दो दीजिए दीजिये लीजिए लीजिये');
const TITLES = set('श्री श्रीमती श्रीमति श्रीमान मिस्टर मिसेज मिसेज़ मिस डॉक्टर डॉ डाक्टर स्वर्गीय स्वर्गीया स्वर्गवासी स्व late लेट मरहूम marhoom shri smt mr mrs dr');
const POSSESSIVE = set('मेरा मेरी मेरे मेरो हमारा हमारी हमारे हमार हमर हमरे मोर मोरे म्हारो म्हारा म्हारे म्हारी उनका उनकी उनके उनकर उनको उनकी my mera meri hamara our का की के रो रा री को कर ka ki ke');
const NAME_WORDS = set('नाम नाव नांव नेम name naam nam');
const COPULA = set('है हैं था थी थे हूँ हूं हु हे ह बा छै छी आय सै सा हो hai tha hu is');
const SELF = set('मैं में मै मुझे मुझको हम i am main mujhe माय इज़ इज');
const FULL = set('पूरा पूरी pura');
// Relatives, for "<relative> का नाम": the carrier for someone else's name, the end of one's own name.
const RELATIVES = set('पिता पिताजी पिताश्री पापा बाबूजी बापू बापूजी बाप ददा dada पति पतिदेव घरवाले घरवाला हसबैंड हसबेंड husband father फादर अम्मा माँ मां माता माताजी मम्मी mother मदर पत्नी wife वाइफ आदमी मालिक धणी बेटे बेटा बेटी पुत्र पुत्री बहू');
// Where context after a name begins.
const TAIL = set(`उम्र उमर साल वर्ष बरस गाँव गांव गाव ग्राम मोहल्ला शहर जिला से सन son s/o d/o w/o और पर लेकिन मगर and but
  लिख लिखो लिखा लिखे बोल बोलो बोलते बोलती बोलें बोले कहते कहती कहें कहिए पुकारते रिटायर्ड रिटायर retired पेंशन पेंशनर
  गुजर उम्र आधार कागज़ कागज बैंक age village`);
// "I don't know", "I won't say it": no name was given.
const DONT_KNOW = [['पता', 'नहीं'], ['नहीं', 'पता'], ['मालूम', 'नहीं'], ['नहीं', 'मालूम'], ['याद', 'नहीं'], ['नहीं', 'याद'], ['भूल', 'गई'], ['भूल', 'गया'], ['सुनाई', 'नहीं'], ['समझ', 'नहीं']]
  .map((pair) => pair.map(wordKey));
const NEGATION = set('नहीं नही नहि नाहीं नाही कोनी कोनि नइ नाँय नांय nahi nahin');
// "I won't say his name": a negation (also ना, थोड़ी, कैसे) before a verb of saying or taking, or "… नहीं सकता".
const REFUSE_NEGATION = set('नहीं नही नहि नाहीं नाही कोनी कोनि नइ नाँय नांय नाय ना न थोड़ी थोड़े थोड़ी कैसे kaise nahi nahin');
const CANNOT = set('सकता सकती सकते सकूँ सकूं');
const REFUSE_VERBS = set('लेते लेती लेता लूँ लूं लेब लेत ले बोलब बोलूँगी बोलूंगा बोलेंगे कहब कहूँगी कहेंगे निकालते निकालती लेंगे लेगी');
// Trailing words after a place or landmark: "थाने के पीछे ही", "पंचायत भवन के पास पड़ता है", "लखनऊ है जी".
const TRAILING = set('जी ही पड़ता पड़ती पड़ते पड़ेगा पड़ेगी पड़ेंगे');
const QUESTION = set('कौन कौनसा कौनसी कौनसे क्या किसका किसकी कैसे which what kaun kya');
// Self-repair markers, for every kind.
const REPAIR = set('सॉरी सारी sorry मतलब matlab यानी यानि');
const ADDRESS_LEAD = set('मेरा पता पते है my address is');
// "आधार कार्ड पे मोहन लाल", "कागज़ में कन्हैया प्रसाद": where the name is written, before the name.
const DOCUMENTS = set('आधार कार्ड कागज़ कागज कागजात कागज़ात पेपर पासबुक बैंक रिकॉर्ड aadhaar card paper passbook');
const IN = set('में मे पे पर मा in on');

const coreOf = (token) => token.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
const PAUSE = /[,।॥;…]$|\.\.+$|-$/u;

/** Tokens with their key and whether a pause (comma, …) follows. */
function tokenize(text) {
  return String(text ?? '')
    .replace(/…/g, '… ')
    .split(/\s+/)
    .filter((t) => t && t !== SCRUBBED && coreOf(t) !== '')
    .map((raw) => ({ raw: raw.replace(SCRUBBED, ''), key: wordKey(coreOf(raw)), pause: PAUSE.test(raw) }));
}

const dropLead = (tokens, ...sets) => {
  let i = 0;
  while (i < tokens.length && sets.some((s) => s.has(tokens[i].key))) i++;
  return tokens.slice(i);
};

/** Restarts: of pause-separated tries, a try that the next one starts again ("हरि… हरिशंकर") is dropped. */
function dropRestarts(tokens) {
  const tries = [[]];
  for (const t of tokens) {
    tries.at(-1).push(t);
    if (t.pause) tries.push([]);
  }
  const kept = tries.filter((s) => s.length).filter((s, i, all) => {
    const next = all[i + 1];
    return !(next && next[0].key.startsWith(s[0].key));
  });
  // The same word twice in a row: "मोहन मोहन प्रसाद" (not digits: "शून्य शून्य" in a PIN code is two zeros)
  return kept.flat().filter((t, i, all) => i === 0 || t.key !== all[i - 1].key || isNumberWord(coreOf(t.raw)));
}

/** After the last self-repair marker, if anything is left there. */
function afterRepair(tokens, markers) {
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (!markers.has(tokens[i].key)) continue;
    const rest = tokens.slice(i + 1);
    if (rest.some((t) => !POLITE.has(t.key) && !markers.has(t.key))) return rest;
  }
  return tokens;
}

/** The first "नाम" that introduces the name ("मेरा नाम", "पिताजी का नाम", "जी नाम"): what follows it. */
function afterCarrier(tokens, someoneElse) {
  for (let i = 0; i < tokens.length; i++) {
    if (!NAME_WORDS.has(tokens[i].key)) continue;
    const before = tokens.slice(0, i).filter((t) => !COPULA.has(t.key));
    const prev = before.at(-1)?.key;
    const prev2 = before.at(-2)?.key;
    const relative = RELATIVES.has(prev) || (POSSESSIVE.has(prev) && RELATIVES.has(prev2));
    const carrier = prev === undefined || POLITE.has(prev) || SELF.has(prev) || FULL.has(prev) || (POSSESSIVE.has(prev) && !RELATIVES.has(prev2)) || relative;
    if (!carrier || (relative && !someoneElse)) continue;
    const rest = dropLead(tokens.slice(i + 1), COPULA, POLITE, WRITE, POSSESSIVE);
    if (rest.length && !TAIL.has(rest[0].key)) return rest;
  }
  return null;
}

/**
 * The words of a free-text answer that are the answer itself, joined with spaces ('' if nothing is left).
 * kind: 'name' (a person's name), 'address' (an address or part of one) or 'text' (a place, "something else").
 */
export function cleanFreeText(text, { kind = 'text', someoneElse = false } = {}) {
  let tokens = tokenize(text);
  if (!tokens.length) return '';

  if (kind === 'name') {
    // "I don't know" leaves nothing, unless they go on after a repair: "भूल गई क्या… नहीं नहीं कौशल्या देवी"
    const known = tokens.reduce((at, t, i) => (DONT_KNOW.some((pair) => t.key === pair[0] && tokens[i + 1]?.key === pair[1]) ? i + 1 : at), -1);
    const repaired = tokens.findLastIndex((t) => REPAIR.has(t.key) || NEGATION.has(t.key));
    if (known >= 0 && repaired <= known) return '';
    if (known >= 0) tokens = tokens.slice(known + 1);
    if (tokens.some((t, i) => REFUSE_NEGATION.has(t.key) && (REFUSE_VERBS.has(tokens[i + 1]?.key) || CANNOT.has(tokens[i + 1]?.key)))) return '';
    tokens = afterRepair(tokens, new Set([...REPAIR, ...NEGATION]));
    // A question back is not an answer: "आधार में रामू है और बैंक में रामेश्वर, कौन सा लिखूं?"
    if (tokens.some((t) => QUESTION.has(t.key))) return '';
    tokens = afterCarrier(tokens, someoneElse) ?? tokens;
    const lead = [POLITE, WRITE, TITLES, POSSESSIVE, NAME_WORDS, COPULA, SELF, FULL, NEGATION, ...(someoneElse ? [RELATIVES] : [])];
    tokens = dropLead(tokens, ...lead);
    const written = tokens.findIndex((t) => IN.has(t.key));
    if (written > 0 && written <= 3 && tokens.slice(0, written).every((t) => DOCUMENTS.has(t.key))) tokens = dropLead(tokens.slice(written + 1), ...lead);
    // The name ends where context starts (or at "नाम" after it: "पुष्पा रानी नाम है मेरा")
    const stop = new Set([...TAIL, ...COPULA, ...NAME_WORDS, ...SELF, ...(someoneElse ? [] : RELATIVES)]);
    // A number ends it when set apart ("रमेश कुमार, 70 साल"); "रमेश 12" stays as said, and is refused as a name.
    const contextNumber = (t, i) => /\d/.test(t.key) && (tokens[i - 1].pause || TAIL.has(tokens[i + 1]?.key));
    const end = tokens.findIndex((t, i) => i > 0 && (stop.has(t.key) || POSSESSIVE.has(t.key) || contextNumber(t, i)));
    if (end > 0) tokens = tokens.slice(0, end);
    tokens = tokens.filter((t) => !POLITE.has(t.key) && !TITLES.has(t.key));
  } else {
    tokens = afterRepair(tokens, REPAIR);
    tokens = dropLead(tokens, POLITE, ...(kind === 'address' ? [ADDRESS_LEAD] : []));
    while (tokens.length > 1 && (COPULA.has(tokens.at(-1).key) || TRAILING.has(tokens.at(-1).key))) tokens = tokens.slice(0, -1);
  }
  tokens = dropRestarts(tokens);
  return tokens
    .map((t) => t.raw)
    .join(' ')
    .replace(/[,।॥;.…?!-]+$/u, '')
    .trim();
}

// ---------------------------------------------------------------------------------------------------------
// Corrections in a spoken number, for every number field: "तीन लाख नहीं, चार लाख", "नहीं नहीं, चार लाख",
// "पचास हज़ार, मतलब साठ", "दो लाख, सॉरी, तीन लाख" keep what comes after the last correction. The two values are
// never added up. "तीन लाख नहीं" alone says what it is not, so the question is asked again. "पचास हज़ार भी नहीं"
// ("not even") is not a correction: it is less than fifty thousand.

const CORRECTION = set('सॉरी सारी sorry मतलब matlab यानी यानि गलती ग़लती galti mistake no नहीं नही नहि नाहीं नाही nahi nahin');
const NOT_EVEN = set('भी bhi');
const RESTATE = set('हाँ हां haan');

/**
 * { text, negatedOnly }: `text` is the part to read the number from. `restate` also treats हाँ as a fresh start
 * ("एक लाख, हाँ एक लाख" is one lakh), for amounts; digit strings don't use it.
 */
export function numberCorrection(text, { restate = false } = {}) {
  const tokens = tokenize(text);
  const join = (list) => list.map((t) => t.raw).join(' ');
  const numeric = (list) => list.length > 0 && parseAmount(join(list)) !== null;
  const markers = restate ? new Set([...CORRECTION, ...RESTATE]) : CORRECTION;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (!markers.has(tokens[i].key)) continue;
    const before = tokens.slice(0, i);
    const rest = tokens.slice(i + 1);
    if (numeric(rest)) {
      let kept = join(rest).replace(/[,।॥;.…?!-]+$/u, '');
      // "पचास हज़ार, मतलब साठ": the scale carries over to a bare small number.
      const scale = lastScaleWord(join(before));
      if (scale && !lastScaleWord(kept) && parseAmount(kept) < 1000) kept = `${kept} ${scale}`;
      return { text: kept, negatedOnly: false };
    }
    if (NEGATION.has(tokens[i].key) && numeric(before) && !NOT_EVEN.has(tokens[i - 1]?.key)) return { text, negatedOnly: true };
  }
  return { text, negatedOnly: false };
}
