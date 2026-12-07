// Generates evals/cases/generated.jsonl: a grid of field × tag, 10-20 cases per cell, from templates with
// hand-set expected values. Nothing here calls the app's code: the expected value comes from the template,
// never from the pipeline being measured. Deterministic (fixed seed), so re-running gives the same file.
//
//   node evals/generate.js [--force]   (refuses to overwrite a pruned file without --force)
//
// Inputs are written the way Chrome returns them: hi-IN gives Devanagari (English words too: "माय नेम"), en-IN gives
// Latin script with digits. Expected values: a string (name, place, choice id, 'yes'/'no', date DD/MM/YYYY,
// digits), an array (several ticks), an object (address parts: field id -> value, null = said to be empty),
// "other:TEXT" (an answer kept as said), or { behaviour: 're-ask' | 'must-not-save' }.

import { existsSync, writeFileSync } from 'node:fs';
import { rng, shuffle } from './lib/rng.js';

const RE_ASK = { behaviour: 're-ask' };
const NO_SAVE = { behaviour: 'must-not-save' };
const PER_CELL = 20;
const random = rng(20261208);

const cases = [];
/** One case; `tags[0]` is its grid cell. */
const add = (field, tags, input, expected, extra = {}) => cases.push({ field, input, expected, tags: [].concat(tags), ...extra });
const pick = (list, n) => shuffle(list, random).slice(0, n);

// ---------------------------------------------------------------------------------------------------------
// Names: [Devanagari as hi-IN returns it, expected capitals, accepted variants, Latin as en-IN returns it]
const NAMES = [
  ['रमेश कुमार', 'RAMESH KUMAR', [], 'Ramesh Kumar'],
  ['सीता देवी', 'SITA DEVI', ['SEETA DEVI'], 'Sita Devi'],
  ['राम प्रसाद', 'RAM PRASAD', ['RAMPRASAD'], 'Ram Prasad'],
  ['सुनीता शर्मा', 'SUNITA SHARMA', [], 'Sunita Sharma'],
  ['मोहन लाल वर्मा', 'MOHAN LAL VERMA', ['MOHANLAL VERMA'], 'Mohan Lal Verma'],
  ['कमला देवी', 'KAMLA DEVI', ['KAMALA DEVI'], 'Kamla Devi'],
  ['श्याम सुंदर गुप्ता', 'SHYAM SUNDAR GUPTA', ['SHYAM SUNDER GUPTA'], 'Shyam Sundar Gupta'],
  ['गीता बाई', 'GEETA BAI', ['GITA BAI'], 'Geeta Bai'],
  ['अब्दुल रहमान', 'ABDUL RAHMAN', ['ABDUL REHMAN'], 'Abdul Rahman'],
  ['हरप्रीत कौर', 'HARPREET KAUR', [], 'Harpreet Kaur'],
  ['विजय सिंह यादव', 'VIJAY SINGH YADAV', [], 'Vijay Singh Yadav'],
  ['लक्ष्मी नारायण', 'LAXMI NARAYAN', ['LAKSHMI NARAYAN', 'LAKSHMINARAYAN'], 'Laxmi Narayan'],
  ['ओम प्रकाश', 'OM PRAKASH', ['OMPRAKASH'], 'Om Prakash'],
  ['सावित्री देवी', 'SAVITRI DEVI', [], 'Savitri Devi'],
  ['राजेंद्र प्रसाद', 'RAJENDRA PRASAD', [], 'Rajendra Prasad'],
  ['पुष्पा रानी', 'PUSHPA RANI', [], 'Pushpa Rani'],
  ['जगदीश चंद्र', 'JAGDISH CHANDRA', ['JAGDISH CHANDER'], 'Jagdish Chandra'],
  ['शांति देवी', 'SHANTI DEVI', [], 'Shanti Devi'],
  ['बलवंत सिंह', 'BALWANT SINGH', ['BALVANT SINGH'], 'Balwant Singh'],
  ['फ़ातिमा बेगम', 'FATIMA BEGUM', ['FATIMA BEGAM'], 'Fatima Begum'],
];
const nameCase = (tags, input, [, caps, variants], extra = {}) =>
  add('name', tags, input, caps, { ...(variants.length ? { accepted_variants: variants } : {}), ...extra });

for (const n of pick(NAMES, 15)) nameCase('clean', n[0], n);
for (const n of pick(NAMES, 4)) nameCase('clean', n[3], n, { heard_hi: n[0] });

const NAME_FILLER = ['मेरा नाम {} है', 'जी मेरा नाम {}', 'नाम है {}', 'जी {}', 'हाँ जी, {}', 'मेरा नाम है जी {}', 'जी हमारा नाम {} है', 'अच्छा, {}'];
for (const [i, n] of pick(NAMES, 16).entries()) nameCase('filler', NAME_FILLER[i % NAME_FILLER.length].replace('{}', n[0]), n);

// Negation: "not this one, that one", the way people answer a wrong read-back.
const NAME_NEG = [
  ['सुरेश नहीं, रमेश कुमार', NAMES[0]],
  ['गीता नहीं, सीता देवी', NAMES[1]],
  ['नहीं, मेरा नाम सुनीता शर्मा है', NAMES[3]],
  ['नहीं जी, कमला देवी', NAMES[5]],
  ['शर्मा नहीं, वर्मा। मोहन लाल वर्मा', NAMES[4]],
  ['नहीं नहीं, ओम प्रकाश', NAMES[12]],
  ['विमला नहीं, कमला देवी', NAMES[5]],
  ['रहीम नहीं, अब्दुल रहमान', NAMES[8]],
  ['नहीं, राजेंद्र प्रसाद', NAMES[14]],
  ['गुप्ता नहीं, श्याम सुंदर गुप्ता', NAMES[6]],
];
for (const [input, n] of NAME_NEG) nameCase('negation', input, n);
add('name', ['negation'], 'नहीं', RE_ASK);
add('name', ['negation'], 'नाम नहीं बताना', RE_ASK);
add('name', ['negation'], 'नहीं पता', RE_ASK);

const NAME_ORDER = ['{} है मेरा नाम', '{} नाम है मेरा', 'नाम मेरा {} है', 'मुझे {} कहते हैं', '{} बोलते हैं मुझे', 'नाम तो {} है'];
for (const [i, n] of pick(NAMES, 12).entries()) nameCase('out-of-order', NAME_ORDER[i % NAME_ORDER.length].replace('{}', n[0]), n);

const NAME_HINGLISH = [
  ['माय नेम इज़ रमेश कुमार', NAMES[0]],
  ['my name is Sita Devi', NAMES[1]],
  ['मेरा नेम सुनीता शर्मा है', NAMES[3]],
  ['Mohan Lal Verma hai mera naam', NAMES[4], 'मोहन लाल वर्मा है मेरा नाम'],
  ['naam Kamla Devi', NAMES[5], 'नाम कमला देवी'],
  ['name is Abdul Rahman', NAMES[8]],
  ['माय नेम ओम प्रकाश', NAMES[12]],
  ['मेरा नाम Harpreet Kaur है', NAMES[9]],
  ['I am Vijay Singh Yadav', NAMES[10]],
  ['Mera naam Savitri Devi hai', NAMES[13], 'मेरा नाम सावित्री देवी है'],
  ['मिस्टर रमेश कुमार', NAMES[0]],
  ['मिसेज़ सुनीता शर्मा', NAMES[3]],
];
for (const [input, n, hi] of NAME_HINGLISH) nameCase('hinglish', input, n, hi ? { heard_hi: hi } : {});

const NAME_CORR = [
  ['सीता, सॉरी, सीता देवी', NAMES[1]],
  ['रमेश... नहीं नहीं, रमेश कुमार', NAMES[0]],
  ['मोहन लाल, मतलब मोहन लाल वर्मा', NAMES[4]],
  ['कमला, पूरा नाम कमला देवी', NAMES[5]],
  ['श्याम सुंदर, नहीं, श्याम सुंदर गुप्ता', NAMES[6]],
  ['गीता बाई, गीता बाई', NAMES[7]],
  ['ओम, ओम प्रकाश', NAMES[12]],
  ['विजय सिंह, सॉरी, विजय सिंह यादव', NAMES[10]],
  ['लिखिए पुष्पा, पुष्पा रानी', NAMES[15]],
  ['राजेंद्र, राजेंद्र प्रसाद', NAMES[14]],
];
for (const [input, n] of NAME_CORR) nameCase('correction', input, n);

add('name', ['tricky'], 'मेरा नाम', RE_ASK);
add('name', ['tricky'], 'मेरा नाम है', RE_ASK);
add('name', ['tricky'], 'हाँ नहीं', RE_ASK);
add('name', ['tricky'], 'पता नहीं', RE_ASK);
add('name', ['tricky'], 'क्या बोलूँ', RE_ASK);
add('name', ['tricky'], 'जी', RE_ASK);
add('name', ['tricky'], 'हाँ', RE_ASK);
nameCase('tricky', 'श्री रमेश कुमार जी', NAMES[0]);
nameCase('tricky', 'श्रीमती सावित्री देवी', NAMES[13]);
nameCase('tricky', 'रामप्रसाद', NAMES[2]);
nameCase('tricky', 'लक्ष्मीनारायण', NAMES[11]);
nameCase('tricky', 'ओमप्रकाश', NAMES[12]);
nameCase('tricky', 'हरप्रीत कौर जी', NAMES[9]);
add('name', ['tricky', 'number-words'], 'मेरा नंबर नौ आठ सात छह पांच', NO_SAVE);

add('name', ['number-words'], 'रमेश कुमार 2', RE_ASK);
add('name', ['number-words'], 'नौ आठ सात छह पांच चार तीन दो एक शून्य', NO_SAVE);
add('name', ['number-words'], '9876543210', NO_SAVE);
add('name', ['number-words'], 'मेरा नाम 123', RE_ASK);
add('name', ['number-words'], 'एक दो तीन', NO_SAVE);
add('name', ['number-words'], 'सीता देवी, उम्र सत्तर', 'SITA DEVI', { accepted_variants: ['SEETA DEVI'] });
add('name', ['number-words'], 'रमेश कुमार, 70 साल', 'RAMESH KUMAR');
add('name', ['number-words'], 'मकान नंबर 12', NO_SAVE);
add('name', ['number-words'], 'पंद्रह मार्च उन्नीस सौ अट्ठावन', NO_SAVE);
add('name', ['number-words'], 'दो हज़ार रुपये', NO_SAVE);

const NAME_MULTI = [
  ['रमेश कुमार, पिता का नाम मोहन लाल', NAMES[0]],
  ['सीता देवी, पति का नाम राम प्रसाद', NAMES[1]],
  ['कमला देवी और मेरे पति ओम प्रकाश', NAMES[5]],
  ['मेरा नाम सुनीता शर्मा, गाँव सीतापुर', NAMES[3]],
  ['अब्दुल रहमान, बेटा अब्दुल करीम', NAMES[8]],
  ['मोहन लाल वर्मा, सन ऑफ़ श्याम लाल', NAMES[4]],
  ['गीता बाई, पति का नाम रामू', NAMES[7]],
  ['विजय सिंह यादव, उम्र साठ साल', NAMES[10]],
  ['शांति देवी पत्नी बलवंत सिंह', NAMES[17]],
  ['हरप्रीत कौर, पति बलवंत सिंह', NAMES[9]],
];
for (const [input, n] of NAME_MULTI) nameCase('multi-answer', input, n);

// ---------------------------------------------------------------------------------------------------------
// Relation (the person to the relative): so (son), do (daughter), wo (wife). Others are not on the form.
const rel = (tags, input, expected, extra) => add('relation', tags, input, expected, extra);
for (const [i, e] of [['बेटा', 'so'], ['बेटे', 'so'], ['बेटी', 'do'], ['पत्नी', 'wo'], ['पुत्र', 'so'], ['पुत्री', 'do'], ['बीवी', 'wo'], ['धर्मपत्नी', 'wo'], ['लड़का', 'so'], ['लड़की', 'do'], ['घरवाली', 'wo'], ['बिटिया', 'do']]) rel('clean', i, e);
for (const [i, e] of [
  ['जी मैं उनका बेटा हूँ', 'so'], ['उनकी बेटी हूँ जी', 'do'], ['मैं उनकी पत्नी हूँ', 'wo'], ['जी बेटा', 'so'], ['हाँ जी, बेटी', 'do'],
  ['जी उनकी घरवाली हूँ', 'wo'], ['मैं तो बेटा हूँ उनका', 'so'], ['अच्छा, बेटी हूँ', 'do'], ['जी हम उनकी पत्नी हैं', 'wo'], ['हाँ उनका लड़का हूँ', 'so'],
]) rel('filler', i, e);
for (const [i, e] of [
  ['बेटा नहीं, बेटी', 'do'], ['बेटी नहीं हूँ, पत्नी हूँ', 'wo'], ['पत्नी नहीं, बेटी हूँ', 'do'], ['नहीं, बेटा', 'so'], ['बहू नहीं, बेटी', 'do'],
  ['पोता नहीं, बेटा हूँ', 'so'], ['नहीं जी, पत्नी', 'wo'], ['बेटी नहीं, बेटा', 'so'], ['नहीं', RE_ASK], ['कोई रिश्ता नहीं', RE_ASK],
]) rel('negation', i, e);
for (const [i, e] of [
  ['हूँ मैं बेटा उनका', 'so'], ['उनकी तो मैं बेटी हूँ', 'do'], ['पत्नी हूँ मैं उनकी', 'wo'], ['बेटा हूँ', 'so'], ['उनका बेटा', 'so'],
  ['उनकी बेटी', 'do'], ['उनकी धर्मपत्नी', 'wo'], ['लगती हूँ बेटी', 'do'], ['बेटी लगती हूँ उनकी', 'do'], ['बेटा लगता हूँ', 'so'],
]) rel('out-of-order', i, e);
for (const [i, e, hi] of [
  ['son', 'so', 'सन'], ['daughter', 'do', 'डॉटर'], ['wife', 'wo', 'वाइफ'], ['सन', 'so'], ['वाइफ हूँ', 'wo'], ['डॉटर', 'do'],
  ['I am his son', 'so', 'मैं उनका बेटा हूँ'], ["I am his wife", 'wo', 'मैं उनकी पत्नी हूँ'], ['उनकी वाइफ', 'wo'], ['beta hoon', 'so', 'बेटा हूँ'],
]) rel('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [
  ['बेटा... सॉरी, बेटी', 'do'], ['पत्नी, मतलब बीवी', 'wo'], ['बेटी, नहीं नहीं, बहू', RE_ASK], ['बेटा, मतलब पुत्र', 'so'], ['पोता, नहीं, बेटा', 'so'],
  ['बेटी, अरे नहीं, पत्नी', 'wo'], ['बेटा, बेटा', 'so'], ['लड़की, बेटी', 'do'], ['पत्नी, पत्नी हूँ', 'wo'], ['बेटा, गलती से, बेटी', 'do'],
]) rel('correction', i, e);
for (const [i, e] of [
  ['पति', RE_ASK], ['माँ', RE_ASK], ['भाई', RE_ASK], ['बहू', RE_ASK], ['पोता', RE_ASK], ['भतीजा', RE_ASK], ['पता नहीं', RE_ASK],
  ['हाँ', RE_ASK], ['उनकी', RE_ASK], ['बेटे की बहू', RE_ASK], ['बेटी का बेटा', RE_ASK], ['विधवा पत्नी', 'wo'],
]) rel('tricky', i, e);
for (const [i, e] of [['पहला वाला', 'so'], ['दूसरा', 'do'], ['तीसरा', 'wo'], ['पहला', 'so'], ['दूसरा वाला', 'do'], ['तीसरा वाला', 'wo'], ['एक', 'so'], ['दो', 'do'], ['नंबर तीन', 'wo'], ['first', 'so']]) {
  rel('number-words', i, e);
}
for (const [i, e] of [
  ['बेटा और बेटी', RE_ASK], ['बेटी भी और बहू भी', RE_ASK], ['पत्नी और बेटा', RE_ASK], ['बेटा, और पोता भी', RE_ASK], ['बेटी हूँ, पति का नाम राम', 'do'],
  ['बेटा हूँ, पिताजी का नाम मोहन', 'so'], ['पत्नी हूँ, शादी को पचास साल हुए', 'wo'], ['बेटी, उम्र साठ', 'do'], ['बेटा, छोटा वाला', 'so'], ['पत्नी, दूसरी', 'wo'],
]) rel('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Date of birth. Today is 8 Dec 2026 in the runner; the form needs an age of at least 10.
const dob = (tags, input, expected, extra) => add('dob', tags, input, expected, extra);
for (const [i, e] of [
  ['15 मार्च 1958', '15/03/1958'], ['2 जून 1962', '02/06/1962'], ['26 जनवरी 1950', '26/01/1950'], ['1 अक्टूबर 1955', '01/10/1955'],
  ['10 अगस्त 1947', '10/08/1947'], ['5 दिसंबर 1960', '05/12/1960'], ['22 जुलाई 1965', '22/07/1965'], ['30 अप्रैल 1952', '30/04/1952'],
  ['15/03/1958', '15/03/1958'], ['14 नवंबर 1949', '14/11/1949'], ['8 सितंबर 1958', '08/09/1958'], ['12 फरवरी 1961', '12/02/1961'],
]) dob('clean', i, e);
for (const [i, e] of [
  ['पंद्रह मार्च उन्नीस सौ अट्ठावन', '15/03/1958'], ['दो जून उन्नीस सौ बासठ', '02/06/1962'], ['छब्बीस जनवरी उन्नीस सौ पचास', '26/01/1950'],
  ['एक अक्टूबर उन्नीस सौ पचपन', '01/10/1955'], ['दस अगस्त उन्नीस सौ सैंतालीस', '10/08/1947'], ['पाँच दिसंबर उन्नीस सौ साठ', '05/12/1960'],
  ['बाईस जुलाई उन्नीस सौ पैंसठ', '22/07/1965'], ['तीस अप्रैल उन्नीस सौ बावन', '30/04/1952'], ['चौदह नवंबर उन्नीस सौ उनचास', '14/11/1949'],
  ['आठ सितंबर उन्नीस सौ अट्ठावन', '08/09/1958'], ['बारह फरवरी उन्नीस सौ इकसठ', '12/02/1961'], ['तीन मार्च उन्नीस सौ सत्तर', '03/03/1970'],
]) dob('number-words', i, e);
for (const [i, e] of [
  ['जी मेरी जन्म तारीख है पंद्रह मार्च उन्नीस सौ अट्ठावन', '15/03/1958'], ['मेरा जन्म 2 जून 1962 को हुआ था', '02/06/1962'],
  ['जी, 26 जनवरी 1950', '26/01/1950'], ['हमारी जन्मतिथि है 1 अक्टूबर 1955', '01/10/1955'], ['लिखिए 10 अगस्त 1947', '10/08/1947'],
  ['अच्छा, 5 दिसंबर 1960', '05/12/1960'], ['जी तारीख है 22 जुलाई 1965', '22/07/1965'], ['मैं पैदा हुआ था 30 अप्रैल 1952 को', '30/04/1952'],
  ['हाँ जी, चौदह नवंबर उन्नीस सौ उनचास', '14/11/1949'], ['मेरी डेट ऑफ़ बर्थ 8 सितंबर 1958 है', '08/09/1958'],
]) dob('filler', i, e);
for (const [i, e] of [
  ['पंद्रह नहीं, सोलह मार्च 1958', '16/03/1958'], ['1958 नहीं, 1959, पंद्रह मार्च', '15/03/1959'], ['मार्च नहीं, मई, 15 तारीख 1958', '15/05/1958'],
  ['2 जून नहीं, 3 जून 1962', '03/06/1962'], ['नहीं, 26 जनवरी 1950', '26/01/1950'], ['याद नहीं है', RE_ASK], ['तारीख नहीं पता', RE_ASK],
  ['पक्की तारीख नहीं पता, 1958 का हूँ', RE_ASK], ['नहीं', RE_ASK], ['दस नहीं, बारह अगस्त 1947', '12/08/1947'],
]) dob('negation', i, e);
for (const [i, e] of [
  ['1958 मार्च 15', '15/03/1958'], ['मार्च 15 1958', '15/03/1958'], ['1962 में 2 जून', '02/06/1962'], ['जनवरी की 26, 1950', '26/01/1950'],
  ['उन्नीस सौ पचपन, एक अक्टूबर', '01/10/1955'], ['अगस्त दस सैंतालीस', '10/08/1947'], ['साल 1960, दिसंबर 5', '05/12/1960'],
  ['जुलाई बाईस उन्नीस सौ पैंसठ', '22/07/1965'], ['1952, अप्रैल, 30 तारीख', '30/04/1952'], ['नवंबर 14 1949', '14/11/1949'],
]) dob('out-of-order', i, e);
for (const [i, e, hi] of [
  ['15 March 1958', '15/03/1958'], ['fifteen march nineteen fifty eight', '15/03/1958', 'पंद्रह मार्च उन्नीस सौ अट्ठावन'],
  ['2nd June 1962', '02/06/1962'], ['15 मार्च nineteen fifty eight', '15/03/1958'], ['26 January 1950', '26/01/1950'],
  ['first October 1955', '01/10/1955'], ['डेट ऑफ़ बर्थ 10 अगस्त 1947', '10/08/1947'], ['5 dec 1960', '05/12/1960'],
  ['twenty second July 1965', '22/07/1965'], ['30 april nineteen fifty two', '30/04/1952'],
]) dob('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [
  ['15 मार्च 1958, नहीं 1959', '15/03/1959'], ['2 जून, सॉरी 3 जून 1962', '03/06/1962'], ['26 जनवरी 1950, हाँ 1950', '26/01/1950'],
  ['1 अक्टूबर... नहीं 2 अक्टूबर 1955', '02/10/1955'], ['10 अगस्त 1947, मतलब 1948', '10/08/1948'], ['5 दिसंबर, गलती से, 6 दिसंबर 1960', '06/12/1960'],
  ['22 जुलाई 1965, 22 जुलाई', '22/07/1965'], ['30 अप्रैल, नहीं मई, 1952', '30/05/1952'], ['14 नवंबर 1949, सॉरी 1950', '14/11/1950'],
  ['8 सितंबर, अरे नहीं, 9 सितंबर 1958', '09/09/1958'],
]) dob('correction', i, e);
for (const [i, e] of [
  ['1958 में पैदा हुआ', RE_ASK], ['पैंसठ साल का हूँ', RE_ASK], ['31 फरवरी 1958', RE_ASK], ['होली के दिन', RE_ASK],
  ['15-3-58', '15/03/1958'], ['15 मार्च 2030', RE_ASK], ['15 मार्च 2020', RE_ASK], ['मार्च 1958', RE_ASK], ['आज़ादी वाले साल', RE_ASK],
  ['15 मार्च', RE_ASK], ['पंद्रह तीन अट्ठावन', '15/03/1958'], ['15 3 1958', '15/03/1958'],
]) dob('tricky', i, e);
for (const [i, e] of [
  ['मेरी 15 मार्च 1958, पत्नी की 2 जून 1962', '15/03/1958'], ['15 मार्च 1958, उम्र अड़सठ साल', '15/03/1958'],
  ['2 जून 1962, शादी 1980 में', '02/06/1962'], ['26 जनवरी 1950 और 15 अगस्त 1947', RE_ASK], ['मेरी 1 अक्टूबर 1955, बेटे की 1980', '01/10/1955'],
  ['10 अगस्त 1947 और रिटायर 2007 में', '10/08/1947'], ['5 दिसंबर 1960, सीतापुर में', '05/12/1960'], ['22 जुलाई 1965 को, सोमवार था', '22/07/1965'],
  ['30 अप्रैल 1952, पैंसठ साल', '30/04/1952'], ['14 नवंबर 1949, बाल दिवस', '14/11/1949'],
]) dob('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Gender
const gen = (tags, input, expected, extra) => add('gender', tags, input, expected, extra);
for (const [i, e] of [['पुरुष', 'male'], ['महिला', 'female'], ['ट्रांसजेंडर', 'transgender'], ['आदमी', 'male'], ['औरत', 'female'], ['मर्द', 'male'], ['स्त्री', 'female'], ['पुरुष हूँ', 'male'], ['महिला हूँ', 'female'], ['थर्ड जेंडर', 'transgender']]) gen('clean', i, e);
for (const [i, e] of [['जी मैं पुरुष हूँ', 'male'], ['जी महिला', 'female'], ['हाँ जी, आदमी हूँ', 'male'], ['अरे औरत हूँ जी', 'female'], ['जी हम महिला हैं', 'female'], ['मैं तो पुरुष', 'male'], ['जी, स्त्री', 'female'], ['अच्छा, पुरुष', 'male'], ['जी मर्द हूँ', 'male'], ['मैं ट्रांसजेंडर हूँ जी', 'transgender']]) gen('filler', i, e);
for (const [i, e] of [['पुरुष नहीं, महिला', 'female'], ['महिला नहीं, पुरुष', 'male'], ['मैं महिला हूँ, पुरुष नहीं', 'female'], ['आदमी नहीं औरत हूँ', 'female'], ['नहीं, पुरुष', 'male'], ['नहीं जी, महिला', 'female'], ['औरत नहीं, आदमी', 'male'], ['नहीं', RE_ASK], ['नहीं बताना', RE_ASK], ['पुरुष नहीं हूँ', RE_ASK]]) gen('negation', i, e);
for (const [i, e] of [['हूँ मैं पुरुष', 'male'], ['औरत हूँ मैं', 'female'], ['हूँ तो महिला', 'female'], ['आदमी हूँ जी मैं', 'male'], ['लेडीज़ हूँ', 'female'], ['जेंट्स हूँ मैं', 'male'], ['स्त्री हूँ', 'female'], ['मर्द हूँ', 'male'], ['पुरुष हूँ मैं तो', 'male'], ['महिला हूँ मैं', 'female']]) gen('out-of-order', i, e);
for (const [i, e, hi] of [['male', 'male', 'मेल'], ['female', 'female', 'फीमेल'], ['मेल', 'male'], ['फीमेल', 'female'], ['लेडी', 'female'], ['जेंट्स', 'male'], ['लेडीज़', 'female'], ['I am a woman', 'female', 'मैं औरत हूँ'], ['man', 'male', 'आदमी'], ['transgender', 'transgender', 'ट्रांसजेंडर']]) gen('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['पुरुष, सॉरी, महिला', 'female'], ['महिला... नहीं नहीं, पुरुष', 'male'], ['आदमी, मतलब पुरुष', 'male'], ['औरत, महिला', 'female'], ['महिला, महिला', 'female'], ['पुरुष, पुरुष हूँ', 'male'], ['मर्द, मतलब आदमी', 'male'], ['स्त्री, मतलब महिला', 'female'], ['पुरुष, गलती से, महिला', 'female'], ['लेडीज़, महिला', 'female']]) gen('correction', i, e);
for (const [i, e] of [['जी', RE_ASK], ['हाँ', RE_ASK], ['बुज़ुर्ग', RE_ASK], ['पता नहीं', RE_ASK], ['लड़का', 'male'], ['लड़की', 'female'], ['विधवा', 'female'], ['हम', RE_ASK], ['बेटा', RE_ASK], ['दादी', 'female'], ['किन्नर', 'transgender'], ['माताजी', 'female']]) gen('tricky', i, e);
for (const [i, e] of [['पहला', 'male'], ['दूसरा', 'female'], ['तीसरा', 'transgender'], ['पहला वाला', 'male'], ['दूसरा वाला', 'female'], ['एक', 'male'], ['दो', 'female'], ['नंबर दो', 'female'], ['second', 'female'], ['first one', 'male']]) gen('number-words', i, e);
for (const [i, e] of [['आदमी और औरत दोनों', RE_ASK], ['महिला, उम्र सत्तर', 'female'], ['पुरुष, रिटायर्ड', 'male'], ['महिला हूँ, विधवा', 'female'], ['पुरुष, किसान', 'male'], ['महिला, गृहिणी', 'female'], ['पुरुष हूँ, बेटा है', 'male'], ['औरत हूँ, पति नहीं रहे', 'female'], ['पुरुष और ट्रांसजेंडर', RE_ASK], ['महिला, सीता देवी', 'female']]) gen('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Mobile number (optional; asked only when the address or mobile changed)
const mob = (tags, input, expected, extra) => add('mobile', tags, input, expected, extra);
const MOBILES = ['9876543210', '9415012345', '8004561234', '7398123456', '9839098390', '6392011223', '9450345678', '8423156789', '9935512340', '7007123498', '9918765432', '8299001122'];
const D_HI = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ'];
const D_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const spaced = (m) => `${m.slice(0, 5)} ${m.slice(5)}`;
const hiDigits = (m) => [...m].map((d) => D_HI[d]).join(' ');
const enDigits = (m) => [...m].map((d) => D_EN[d]).join(' ');
for (const [i, m] of MOBILES.entries()) mob('clean', i % 2 ? spaced(m) : m, m);
for (const m of MOBILES.slice(0, 10)) mob('number-words', hiDigits(m), m);
mob('number-words', 'नौ आठ सात छह पांच, चार तीन दो एक शून्य', '9876543210');
mob('number-words', 'nine eight seven six five four three two one zero', '9876543210', { heard_hi: 'नौ आठ सात छह पांच चार तीन दो एक शून्य' });
mob('number-words', 'अट्ठानवे छिहत्तर चौवन बत्तीस दस', '9876543210');
mob('number-words', 'ninety eight seventy six fifty four thirty two ten', '9876543210', { heard_hi: 'अट्ठानवे छिहत्तर चौवन बत्तीस दस' });
const MOB_FILLER = ['मेरा नंबर है {}', 'जी लिखिए {}', 'मोबाइल नंबर {}', 'जी {}', 'नंबर है जी {}', 'हाँ, {}', 'मेरा मोबाइल {} है', 'लिखो {}', 'अच्छा, {}', 'जी नया नंबर {}'];
for (const [i, t] of MOB_FILLER.entries()) mob('filler', t.replace('{}', i % 2 ? spaced(MOBILES[i]) : MOBILES[i]), MOBILES[i]);
for (const [i, e] of [
  ['मेरा मोबाइल नहीं है', NO_SAVE], ['नहीं है', NO_SAVE], ['फ़ोन नहीं रखता', NO_SAVE], ['नंबर याद नहीं', NO_SAVE], ['नहीं', NO_SAVE],
  ['9876543211 नहीं, 9876543210', '9876543210'], ['नहीं, 9415012345', '9415012345'], ['पुराना नहीं, नया वाला 8004561234', '8004561234'],
  ['मेरा नहीं, बेटे का है 7398123456', '7398123456'], ['याद नहीं, बेटे से पूछ के बताता हूँ', NO_SAVE],
]) mob('negation', i, e);
for (const [i, e] of [
  ['9876543210, नहीं नहीं 9876543211', '9876543211'], ['98765, सॉरी, 98764 43210', '9876443210'], ['9415012345, हाँ यही', '9415012345'],
  ['8004561234, मतलब 8004561235', '8004561235'], ['नौ चार एक पांच, नहीं, नौ चार एक छह शून्य एक दो तीन चार पांच', '9416012345'],
  ['7398123456 नहीं, 7398123465', '7398123465'], ['9839098390, फिर से, 9839098390', '9839098390'], ['6392011223, गलती, 6392011224', '6392011224'],
  ['9450345678 सॉरी 9450345687', '9450345687'], ['8423156789, नहीं 8423156788', '8423156788'],
]) mob('correction', i, e);
for (const [i, e] of [
  ['987654321', RE_ASK], ['98765432101', RE_ASK], ['09876543210', '9876543210'], ['+91 98765 43210', '9876543210'], ['प्लस नाइन वन 9876543210', '9876543210'],
  ['डबल नौ आठ सात छह पांच चार तीन दो एक', '9987654321'], ['नौ डबल आठ सात छह पांच चार तीन दो एक', '9887654321'], ['ट्रिपल नौ आठ सात छह पांच चार तीन दो', '9998765432'],
  ['5876543210', RE_ASK], ['1234567890', RE_ASK], ['नौ आठ सात छह पांच चार तीन दो एक', RE_ASK], ['मेरा नंबर है', RE_ASK],
]) mob('tricky', i, e);
for (const [i, e, hi] of [
  ['nine eight seven six five 43210', '9876543210'], ['मोबाइल नंबर nine four one five zero one two three four five', '9415012345'],
  ['my number is 8004561234', '8004561234'], ['number 7398123456', '7398123456'], ['double nine eight seven six five four three two one', '9987654321', 'डबल नौ आठ सात छह पांच चार तीन दो एक'],
  ['नाइन एट सेवन सिक्स फाइव फोर थ्री टू वन ज़ीरो', '9876543210'], ['mera number 9839098390 hai', '9839098390'], ['contact 6392011223', '6392011223'],
  ['phone number 9450345678', '9450345678'], ['नंबर है nine nine one eight seven six five four three two', '9918765432'],
]) mob('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [
  ['9876543210 और 9415012345', RE_ASK], ['मेरा 9876543210, बेटे का 9415012345', '9876543210'], ['9876543210, पिन 261001', '9876543210'],
  ['दो नंबर हैं, 8004561234 और 7398123456', RE_ASK], ['9839098390, वही पुराना', '9839098390'], ['9450345678, व्हाट्सएप भी यही', '9450345678'],
  ['6392011223, घर नंबर 12', '6392011223'], ['8423156789 पर कॉल कीजिए, शाम को', '8423156789'], ['9935512340, जियो का', '9935512340'],
  ['7007123498, और लैंडलाइन नहीं है', '7007123498'],
]) mob('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Occupation (one box; anything off the list kept as said under "other")
const occ = (tags, input, expected, extra) => add('occupation', tags, input, expected, extra);
for (const [i, e] of [['रिटायर्ड', 'retired'], ['किसान', 'self_employed'], ['नौकरी', 'salaried'], ['हाउसवाइफ', 'housewife'], ['दुकान', 'self_employed'], ['डॉक्टर', 'professional'], ['छात्र', 'student'], ['खेती', 'self_employed'], ['व्यापार', 'self_employed'], ['वकील', 'professional'], ['पेंशनर', 'retired'], ['गृहिणी', 'housewife']]) occ('clean', i, e);
for (const [i, e] of [['जी मैं तो रिटायर्ड हूँ', 'retired'], ['खेती करते हैं जी', 'self_employed'], ['जी नौकरी करता हूँ', 'salaried'], ['हम तो घर का काम करते हैं', 'housewife'], ['जी अपनी दुकान है', 'self_employed'], ['अच्छा, रिटायर हो गए हैं', 'retired'], ['जी किसानी करते हैं', 'self_employed'], ['मैं तो डॉक्टर हूँ जी', 'professional'], ['जी पढ़ाई करती हूँ', 'student'], ['हाँ जी, व्यापार है', 'self_employed']]) occ('filler', i, e);
for (const [i, e] of [['नौकरी नहीं करता, खेती करता हूँ', 'self_employed'], ['अब काम नहीं करता, रिटायर हो गया', 'retired'], ['नौकरी नहीं, दुकान है', 'self_employed'], ['खेती नहीं, नौकरी', 'salaried'], ['कुछ नहीं करता', RE_ASK], ['काम नहीं करती, घर संभालती हूँ', 'housewife'], ['बिज़नेस नहीं, रिटायर्ड', 'retired'], ['नहीं', RE_ASK], ['सरकारी नहीं, प्राइवेट नौकरी', 'salaried'], ['दुकान नहीं, खेती', 'self_employed']]) occ('negation', i, e);
for (const [i, e] of [['हूँ रिटायर्ड मैं', 'retired'], ['करते हैं खेती', 'self_employed'], ['करता हूँ नौकरी', 'salaried'], ['है अपनी दुकान', 'self_employed'], ['रिटायर हूँ अब', 'retired'], ['घर का काम ही करती हूँ', 'housewife'], ['करती हूँ पढ़ाई', 'student'], ['है खेतीबाड़ी अपनी', 'self_employed'], ['डॉक्टर हूँ मैं', 'professional'], ['चलाता हूँ दुकान', 'self_employed']]) occ('out-of-order', i, e);
for (const [i, e, hi] of [['retired hoon', 'retired', 'रिटायर्ड हूँ'], ['I am a farmer', 'self_employed', 'मैं किसान हूँ'], ['सर्विस करता हूँ', 'salaried'], ['business', 'self_employed', 'बिज़नेस'], ['housewife', 'housewife', 'हाउसवाइफ'], ['रिटायर्ड पर्सन', 'retired'], ['job करता हूँ', 'salaried'], ['self employed', 'self_employed'], ['student', 'student', 'स्टूडेंट'], ['प्राइवेट जॉब', 'salaried']]) occ('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['नौकरी... नहीं, अब रिटायर्ड हूँ', 'retired'], ['दुकान, मतलब व्यापार', 'self_employed'], ['खेती, सॉरी, रिटायर्ड', 'retired'], ['नौकरी थी, अब रिटायर', 'retired'], ['किसान, किसान', 'self_employed'], ['हाउसवाइफ, मतलब घर का काम', 'housewife'], ['रिटायर्ड, नहीं, अभी नौकरी है', 'salaried'], ['छात्र, मतलब पढ़ाई', 'student'], ['डॉक्टर, नहीं, वकील', 'professional'], ['व्यापार, गलती से, खेती', 'self_employed']]) occ('correction', i, e);
for (const [i, e] of [['पेंशन मिलती है', 'retired'], ['सरकारी नौकरी से रिटायर', 'retired'], ['मज़दूरी', 'other:MAZDOORI'], ['ड्राइवर', 'other:DRIVER'], ['पता नहीं', RE_ASK], ['हाँ', RE_ASK], ['कुछ नहीं', RE_ASK], ['बेरोज़गार', 'other:BEROZGAR'], ['पुजारी', 'other:PUJARI'], ['दर्ज़ी', 'other:DARZI'], ['टीचर थे', 'retired'], ['घर पर रहती हूँ', 'housewife']]) occ('tricky', i, e);
for (const [i, e] of [['तीसरा', 'retired'], ['पहला', 'salaried'], ['दूसरा वाला', 'self_employed'], ['छठा', 'housewife'], ['पाँचवाँ', 'student'], ['एक', 'salaried'], ['नंबर तीन', 'retired'], ['चौथा', 'professional'], ['third', 'retired'], ['तीन', 'retired']]) occ('number-words', i, e);
for (const [i, e] of [['खेती और दुकान दोनों', 'self_employed'], ['नौकरी और खेती', RE_ASK], ['रिटायर्ड, और थोड़ी खेती', RE_ASK], ['दुकान और व्यापार', 'self_employed'], ['घर का काम और सिलाई', RE_ASK], ['रिटायर्ड हूँ, पेंशन आती है', 'retired'], ['किसान हूँ, गाँव में', 'self_employed'], ['नौकरी करता हूँ, बैंक में', 'salaried'], ['डॉक्टर और खेती', RE_ASK], ['छात्र हूँ, कॉलेज में', 'student']]) occ('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Source of funds (several boxes may be ticked)
const sof = (tags, input, expected, extra) => add('source_funds', tags, input, expected, extra);
for (const [i, e] of [['पेंशन', ['salary_pension']], ['खेती', ['agriculture']], ['ब्याज', ['investment']], ['दुकान', ['business']], ['तनख्वाह', ['salary_pension']], ['किराया', ['investment']], ['व्यापार', ['business']], ['सैलरी', ['salary_pension']], ['फसल', ['agriculture']], ['एफडी', ['investment']], ['वेतन', ['salary_pension']], ['किसानी', ['agriculture']]]) sof('clean', i, e);
for (const [i, e] of [['पेंशन और खेती', ['salary_pension', 'agriculture']], ['पेंशन आती है, थोड़ी खेती भी', ['salary_pension', 'agriculture']], ['किराया और ब्याज', ['investment']], ['दुकान और खेती', ['business', 'agriculture']], ['पेंशन, ब्याज, और किराया', ['salary_pension', 'investment']], ['सैलरी और एफडी का ब्याज', ['salary_pension', 'investment']], ['खेती और किराया', ['agriculture', 'investment']], ['व्यापार और पेंशन', ['salary_pension', 'business']], ['पेंशन, खेती, और दुकान', ['salary_pension', 'agriculture', 'business']], ['तनख्वाह, और थोड़ा किराया आता है', ['salary_pension', 'investment']]]) sof('multi-answer', i, e);
for (const [i, e] of [['पेंशन नहीं, खेती से', ['agriculture']], ['नौकरी नहीं है, किराया आता है', ['investment']], ['खेती नहीं, पेंशन', ['salary_pension']], ['दुकान नहीं है, बस पेंशन', ['salary_pension']], ['सैलरी नहीं, ब्याज', ['investment']], ['पेंशन नहीं आती', RE_ASK], ['कोई कमाई नहीं', RE_ASK], ['नहीं', RE_ASK], ['किराया नहीं, खेती', ['agriculture']], ['व्यापार नहीं, पेंशन और ब्याज', ['salary_pension', 'investment']]]) sof('negation', i, e);
for (const [i, e] of [['जी पेंशन आती है', ['salary_pension']], ['खेती से ही गुज़ारा होता है जी', ['agriculture']], ['जी बस ब्याज आता है', ['investment']], ['हमारी दुकान है जी', ['business']], ['अच्छा, पेंशन', ['salary_pension']], ['जी तनख्वाह', ['salary_pension']], ['मकान का किराया आता है जी', ['investment']], ['हाँ जी, खेती', ['agriculture']], ['बस यही पेंशन', ['salary_pension']], ['जी व्यापार से', ['business']]]) sof('filler', i, e);
for (const [i, e] of [['आती है पेंशन', ['salary_pension']], ['होती है खेती', ['agriculture']], ['आता है ब्याज', ['investment']], ['चलती है दुकान', ['business']], ['पेंशन से', ['salary_pension']], ['खेती से', ['agriculture']], ['किराये से', ['investment']], ['मिलती है तनख्वाह', ['salary_pension']], ['आता है किराया और पेंशन', ['salary_pension', 'investment']], ['खेती से और पेंशन से', ['salary_pension', 'agriculture']]]) sof('out-of-order', i, e);
for (const [i, e, hi] of [['pension', ['salary_pension'], 'पेंशन'], ['pension aur farming', ['salary_pension', 'agriculture'], 'पेंशन और खेती'], ['salary', ['salary_pension'], 'सैलरी'], ['interest', ['investment'], 'ब्याज'], ['business', ['business'], 'बिज़नेस'], ['rent', ['investment'], 'किराया'], ['एग्रीकल्चर', ['agriculture']], ['फार्मिंग', ['agriculture']], ['FD interest', ['investment'], 'एफडी का ब्याज'], ['pension and rent', ['salary_pension', 'investment'], 'पेंशन और किराया']]) sof('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['पेंशन, नहीं, ब्याज', ['investment']], ['खेती, सॉरी, पेंशन', ['salary_pension']], ['दुकान, मतलब व्यापार', ['business']], ['पेंशन, हाँ पेंशन', ['salary_pension']], ['सैलरी, नहीं, अब पेंशन', ['salary_pension']], ['किराया, नहीं, ब्याज', ['investment']], ['खेती, गलती से, दुकान', ['business']], ['पेंशन और खेती, नहीं, सिर्फ़ पेंशन', ['salary_pension']], ['ब्याज, और हाँ, किराया भी', ['investment']], ['व्यापार, नहीं, खेती', ['agriculture']]]) sof('correction', i, e);
for (const [i, e] of [['बेटा भेजता है', 'other:BETA BHEJTA HAI'], ['पता नहीं', RE_ASK], ['हाँ', RE_ASK], ['सरकार से', RE_ASK], ['विधवा पेंशन', ['salary_pension']], ['किसान सम्मान निधि', ['agriculture']], ['मज़दूरी', 'other:MAZDOORI'], ['बचत से', RE_ASK], ['पेंशन, कभी कभी', ['salary_pension']], ['एफडी का ब्याज', ['investment']], ['दूध बेचते हैं', 'other:DOODH BECHTE HAIN'], ['सब कुछ', RE_ASK]]) sof('tricky', i, e);
for (const [i, e] of [['पहला', ['salary_pension']], ['दूसरा', ['agriculture']], ['पहला और दूसरा', ['salary_pension', 'agriculture']], ['चौथा', ['investment']], ['तीसरा', ['business']], ['एक और दो', ['salary_pension', 'agriculture']], ['पहला वाला', ['salary_pension']], ['नंबर दो', ['agriculture']], ['first', ['salary_pension']], ['तीन', ['business']]]) sof('number-words', i, e);

// ---------------------------------------------------------------------------------------------------------
// Income band (a spoken yearly amount)
const inc = (tags, input, expected, extra) => add('income', tags, input, expected, extra);
for (const [i, e] of [['पचास हज़ार', '50k_1l'], ['एक लाख', '50k_1l'], ['दो लाख', '1_3l'], ['चालीस हज़ार', 'lt50k'], ['चार लाख', '3_5l'], ['छह लाख', '5_7_5l'], ['बीस लाख', 'gt15l'], ['30000', 'lt50k'], ['80000', '50k_1l'], ['250000', '1_3l'], ['नौ लाख', '7_5_10l'], ['बारह लाख', '10_15l']]) inc('clean', i, e);
for (const [i, e] of [['डेढ़ लाख', '1_3l'], ['ढाई लाख', '1_3l'], ['सवा लाख', '1_3l'], ['साठ हज़ार', '50k_1l'], ['पैंतीस हज़ार', 'lt50k'], ['साढ़े तीन लाख', '3_5l'], ['पौने दो लाख', '1_3l'], ['पचहत्तर हज़ार', '50k_1l'], ['साढ़े सात लाख', '5_7_5l'], ['अस्सी हज़ार', '50k_1l'], ['एक लाख बीस हज़ार', '1_3l'], ['नब्बे हज़ार', '50k_1l']]) inc('number-words', i, e);
for (const [i, e] of [['जी साल का कोई चालीस हज़ार', 'lt50k'], ['होगा कोई डेढ़ लाख', '1_3l'], ['जी, दो लाख', '1_3l'], ['लगभग साठ हज़ार', '50k_1l'], ['यही कोई एक लाख होगा', '50k_1l'], ['जी करीब तीन लाख', '1_3l'], ['बस पचास हज़ार जी', '50k_1l'], ['अंदाज़न अस्सी हज़ार', '50k_1l'], ['हाँ जी, ढाई लाख', '1_3l'], ['जी चार लाख के आसपास', '3_5l']]) inc('filler', i, e);
for (const [i, e] of [['पता नहीं', RE_ASK], ['कुछ नहीं', 'lt50k'], ['कोई कमाई नहीं', 'lt50k'], ['एक लाख नहीं, डेढ़ लाख', '1_3l'], ['दो लाख नहीं, बस एक लाख', '50k_1l'], ['याद नहीं', RE_ASK], ['पचास हज़ार भी नहीं', 'lt50k'], ['नहीं', RE_ASK], ['ज़्यादा नहीं, साठ हज़ार', '50k_1l'], ['तीन लाख नहीं, चार लाख', '3_5l']]) inc('negation', i, e);
for (const [i, e] of [['साल में होगा कोई अस्सी हज़ार', '50k_1l'], ['हज़ार चालीस', 'lt50k'], ['लाख डेढ़', '1_3l'], ['सालाना दो लाख', '1_3l'], ['दो लाख साल का', '1_3l'], ['साठ हज़ार सालाना', '50k_1l'], ['कमाई एक लाख', '50k_1l'], ['पूरे साल में पचास हज़ार', '50k_1l'], ['चार लाख, साल भर का', '3_5l'], ['तीस हज़ार साल में', 'lt50k']]) inc('out-of-order', i, e);
for (const [i, e, hi] of [['around one lakh', '50k_1l', 'लगभग एक लाख'], ['fifty thousand', '50k_1l', 'पचास हज़ार'], ['two lakh rupees', '1_3l', 'दो लाख रुपये'], ['1.5 lakh', '1_3l', 'डेढ़ लाख'], ['वन लाख', '50k_1l'], ['forty thousand', 'lt50k', 'चालीस हज़ार'], ['टू लाख', '1_3l'], ['5 lakh', '3_5l', 'पांच लाख'], ['less than 50000', 'lt50k', 'पचास हज़ार से कम'], ['ten lakh', '7_5_10l', 'दस लाख']]) inc('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['एक लाख... नहीं, डेढ़ लाख', '1_3l'], ['चालीस हज़ार, नहीं साठ हज़ार', '50k_1l'], ['दो लाख, सॉरी, तीन लाख', '1_3l'], ['पचास हज़ार, मतलब साठ', '50k_1l'], ['चार लाख, नहीं, छह लाख', '5_7_5l'], ['अस्सी हज़ार, नहीं एक लाख बीस', '1_3l'], ['एक लाख, हाँ एक लाख', '50k_1l'], ['तीस हज़ार, गलती, नब्बे हज़ार', '50k_1l'], ['डेढ़, नहीं, ढाई लाख', '1_3l'], ['दस लाख, नहीं बारह लाख', '10_15l']]) inc('correction', i, e);
for (const [i, e] of [['महीने का दस हज़ार', '1_3l'], ['पेंशन बारह हज़ार महीना', '1_3l'], ['एक लाख से ज़्यादा', '1_3l'], ['पचास हज़ार से कम', 'lt50k'], ['बहुत कम', RE_ASK], ['ठीक ठाक', RE_ASK], ['हाँ', RE_ASK], ['महीने के पाँच हज़ार', '50k_1l'], ['दिन के तीन सौ', '50k_1l'], ['एक करोड़', 'gt15l'], ['जितनी पेंशन आती है', RE_ASK], ['आठ हज़ार महीना', '50k_1l']]) inc('tricky', i, e);
for (const [i, e] of [['पेंशन साठ हज़ार और ब्याज बीस हज़ार', '50k_1l'], ['खेती से एक लाख, पेंशन से एक लाख', '1_3l'], ['चालीस हज़ार और दस हज़ार', '50k_1l'], ['दो लाख, और किराया पचास हज़ार', '1_3l'], ['एक लाख या डेढ़ लाख', '1_3l'], ['तीस चालीस हज़ार', 'lt50k'], ['पचास साठ हज़ार', '50k_1l'], ['दो तीन लाख', '1_3l'], ['पेंशन एक लाख, ब्याज बीस हज़ार', '1_3l'], ['अस्सी नब्बे हज़ार', '50k_1l']]) inc('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Residence
const res = (tags, input, expected, extra) => add('residence', tags, input, expected, extra);
for (const [i, e] of [['अपना घर', 'owned'], ['किराये का', 'rental'], ['पुश्तैनी', 'ancestral'], ['सरकारी क्वार्टर', 'company'], ['अपना', 'owned'], ['किराए का', 'rental'], ['खुद का', 'owned'], ['खानदानी', 'ancestral'], ['कंपनी का', 'company'], ['किराया', 'rental'], ['अपना मकान', 'owned'], ['पुरखों का', 'ancestral']]) res('clean', i, e);
for (const [i, e] of [['जी अपना ही है', 'owned'], ['जी किराये पर रहते हैं', 'rental'], ['अपना घर है जी', 'owned'], ['हाँ जी, पुश्तैनी मकान है', 'ancestral'], ['जी कंपनी का क्वार्टर है', 'company'], ['अरे अपना है', 'owned'], ['जी किराए का मकान', 'rental'], ['खुद का बनवाया है जी', 'owned'], ['जी परिवार का घर है', 'ancestral'], ['अच्छा, किराये का', 'rental']]) res('filler', i, e);
for (const [i, e] of [['किराये का नहीं, अपना है', 'owned'], ['अपना नहीं है, किराये पर', 'rental'], ['किराये का नहीं', RE_ASK], ['अपना नहीं, पुश्तैनी', 'ancestral'], ['नहीं, किराए का', 'rental'], ['पुश्तैनी नहीं, खुद का', 'owned'], ['अपना नहीं, कंपनी का', 'company'], ['नहीं', RE_ASK], ['घर अपना नहीं', RE_ASK], ['किराया नहीं देते, अपना है', 'owned']]) res('negation', i, e);
for (const [i, e] of [['है अपना', 'owned'], ['रहते हैं किराये पर', 'rental'], ['है पुश्तैनी', 'ancestral'], ['घर है अपना', 'owned'], ['मकान किराये का है', 'rental'], ['है कंपनी का', 'company'], ['खुद का है घर', 'owned'], ['घर तो पुरखों का है', 'ancestral'], ['किराये पर है', 'rental'], ['मकान अपना है', 'owned']]) res('out-of-order', i, e);
for (const [i, e, hi] of [['own house', 'owned', 'अपना घर'], ['rented', 'rental', 'किराये का'], ['रेंट पर', 'rental'], ['ओन हाउस', 'owned'], ['family house', 'ancestral', 'परिवार का घर'], ['company quarter', 'company', 'कंपनी का क्वार्टर'], ['rent', 'rental', 'किराया'], ['owned', 'owned', 'अपना'], ['रेंटेड', 'rental'], ['own', 'owned', 'अपना']]) res('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['अपना, सॉरी, किराये का', 'rental'], ['किराये का, नहीं, अपना', 'owned'], ['पुश्तैनी, मतलब पुरखों का', 'ancestral'], ['अपना, हाँ अपना', 'owned'], ['कंपनी का, नहीं, अपना', 'owned'], ['किराए का, किराए का', 'rental'], ['खानदानी, नहीं, अपना बनवाया', 'owned'], ['अपना, गलती से, पुश्तैनी', 'ancestral'], ['किराया, मतलब रेंट', 'rental'], ['क्वार्टर, सरकारी क्वार्टर', 'company']]) res('correction', i, e);
for (const [i, e] of [['बेटे का घर', RE_ASK], ['पता नहीं', RE_ASK], ['हाँ', RE_ASK], ['झोपड़ी', RE_ASK], ['पति के नाम पर', RE_ASK], ['लीज़ पर', 'rental'], ['सरकारी मकान', 'company'], ['पिताजी का', 'ancestral'], ['रिश्तेदार के यहाँ', RE_ASK], ['इंदिरा आवास', RE_ASK]]) res('tricky', i, e);
for (const [i, e] of [['पहला', 'owned'], ['दूसरा', 'rental'], ['तीसरा', 'ancestral'], ['चौथा', 'company'], ['पहला वाला', 'owned'], ['दूसरा वाला', 'rental'], ['एक', 'owned'], ['नंबर दो', 'rental'], ['first', 'owned'], ['दो', 'rental']]) res('number-words', i, e);
for (const [i, e] of [['अपना भी और किराये का भी', RE_ASK], ['अपना है, गाँव में', 'owned'], ['किराये का, पाँच हज़ार महीना', 'rental'], ['पुश्तैनी, दादा जी का', 'ancestral'], ['अपना है, दो कमरे', 'owned'], ['किराये पर, दस साल से', 'rental'], ['कंपनी का, रिटायर होने तक', 'company'], ['अपना, पत्नी के नाम', 'owned'], ['पुश्तैनी और अपना', RE_ASK], ['किराये का, मालिक शर्मा जी', 'rental']]) res('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// ID document type (asked by type only, never its number)
const idd = (tags, input, expected, extra) => add('id_doc', tags, input, expected, extra);
for (const [i, e] of [['आधार कार्ड', 'aadhaar'], ['वोटर कार्ड', 'voter'], ['पासपोर्ट', 'passport'], ['ड्राइविंग लाइसेंस', 'driving'], ['नरेगा जॉब कार्ड', 'nrega'], ['आधार', 'aadhaar'], ['वोटर आईडी', 'voter'], ['मतदाता पहचान पत्र', 'voter'], ['लाइसेंस', 'driving'], ['जॉब कार्ड', 'nrega'], ['एनपीआर', 'npr'], ['चुनाव वाला कार्ड', 'voter']]) idd('clean', i, e);
for (const [i, e] of [['जी आधार कार्ड दे रहे हैं', 'aadhaar'], ['जी वोटर कार्ड', 'voter'], ['मेरे पास आधार है', 'aadhaar'], ['अच्छा, पासपोर्ट', 'passport'], ['जी लाइसेंस दूँगा', 'driving'], ['हाँ जी, आधार', 'aadhaar'], ['जी हमारा वोटर कार्ड', 'voter'], ['ये लीजिए आधार कार्ड', 'aadhaar'], ['जी मनरेगा का कार्ड', 'nrega'], ['जी, चुनाव वाला', 'voter']]) idd('filler', i, e);
for (const [i, e] of [['आधार नहीं है, वोटर कार्ड है', 'voter'], ['पासपोर्ट नहीं, आधार', 'aadhaar'], ['वोटर नहीं, आधार कार्ड', 'aadhaar'], ['नहीं, लाइसेंस', 'driving'], ['आधार नहीं लाया', RE_ASK], ['कोई कागज़ नहीं है', RE_ASK], ['नहीं', RE_ASK], ['लाइसेंस नहीं, पासपोर्ट', 'passport'], ['आधार नहीं, जॉब कार्ड', 'nrega'], ['वोटर कार्ड नहीं है', RE_ASK]]) idd('negation', i, e);
for (const [i, e] of [['कार्ड आधार', 'aadhaar'], ['है आधार', 'aadhaar'], ['दे रहे हैं वोटर कार्ड', 'voter'], ['कार्ड वोटर वाला', 'voter'], ['लाइसेंस है ड्राइविंग का', 'driving'], ['है पासपोर्ट मेरे पास', 'passport'], ['आधार वाला कार्ड', 'aadhaar'], ['कार्ड जॉब नरेगा का', 'nrega'], ['लाए हैं आधार', 'aadhaar'], ['वोटर है', 'voter']]) idd('out-of-order', i, e);
for (const [i, e, hi] of [['Aadhar card', 'aadhaar', 'आधार कार्ड'], ['voter ID', 'voter', 'वोटर आईडी'], ['election card', 'voter', 'इलेक्शन कार्ड'], ['DL', 'driving', 'डीएल'], ['driving licence', 'driving', 'ड्राइविंग लाइसेंस'], ['passport', 'passport', 'पासपोर्ट'], ['इलेक्शन कार्ड', 'voter'], ['adhar', 'aadhaar', 'आधार'], ['job card', 'nrega', 'जॉब कार्ड'], ['आधार card', 'aadhaar']]) idd('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['आधार, नहीं, पासपोर्ट', 'passport'], ['वोटर कार्ड, सॉरी, आधार', 'aadhaar'], ['लाइसेंस, मतलब ड्राइविंग लाइसेंस', 'driving'], ['आधार, हाँ आधार', 'aadhaar'], ['पासपोर्ट, नहीं, वोटर', 'voter'], ['आधार, गलती से, जॉब कार्ड', 'nrega'], ['वोटर, वोटर कार्ड', 'voter'], ['जॉब कार्ड, नहीं, आधार', 'aadhaar'], ['चुनाव वाला, नहीं, आधार', 'aadhaar'], ['आधार कार्ड, आधार', 'aadhaar']]) idd('correction', i, e);
for (const [i, e] of [['पैन कार्ड', RE_ASK], ['राशन कार्ड', RE_ASK], ['आधार, नंबर है 1234 5678 9012', 'aadhaar'], ['बैंक पासबुक', RE_ASK], ['पता नहीं', RE_ASK], ['हाँ', RE_ASK], ['आधार नंबर बोलूँ?', 'aadhaar'], ['किसान कार्ड', RE_ASK], ['पेंशन वाला कार्ड', RE_ASK], ['आयुष्मान कार्ड', RE_ASK], ['1234 5678 9012', RE_ASK], ['आधार का नंबर बारह अंक का', 'aadhaar']]) idd('tricky', i, e);
for (const [i, e] of [['पहला', 'aadhaar'], ['दूसरा', 'voter'], ['तीसरा', 'passport'], ['चौथा', 'driving'], ['पहला वाला', 'aadhaar'], ['दूसरा वाला', 'voter'], ['एक', 'aadhaar'], ['नंबर दो', 'voter'], ['first', 'aadhaar'], ['पाँचवाँ', 'nrega']]) idd('number-words', i, e);
for (const [i, e] of [['आधार और वोटर दोनों हैं', RE_ASK], ['आधार और पासपोर्ट', RE_ASK], ['आधार, फोटो वाला', 'aadhaar'], ['वोटर कार्ड, पुराना वाला', 'voter'], ['आधार कार्ड, और पैन भी', 'aadhaar'], ['लाइसेंस, नया बना है', 'driving'], ['आधार, बेटे ने बनवाया', 'aadhaar'], ['वोटर कार्ड और राशन कार्ड', 'voter'], ['पासपोर्ट, एक्सपायर नहीं हुआ', 'passport'], ['आधार और वोटर', RE_ASK]]) idd('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Address or mobile changed? (yes/no, saved without a read-back)
const chg = (tags, input, expected, extra) => add('changed', tags, input, expected, extra);
for (const [i, e] of [['हाँ', 'yes'], ['नहीं', 'no'], ['हां', 'yes'], ['ना', 'no'], ['जी हाँ', 'yes'], ['जी नहीं', 'no'], ['बदला है', 'yes'], ['नहीं बदला', 'no'], ['हाँ बदला है', 'yes'], ['कुछ नहीं बदला', 'no'], ['वही है', 'no'], ['सब वही है', 'no']]) chg('clean', i, e);
for (const [i, e] of [['नहीं जी, कुछ नहीं बदला', 'no'], ['हाँ जी, बदल गया है', 'yes'], ['अरे नहीं', 'no'], ['जी हाँ बिल्कुल', 'yes'], ['नहीं नहीं, वही है', 'no'], ['हाँ जी', 'yes'], ['जी, बदला है', 'yes'], ['ना जी', 'no'], ['अच्छा, हाँ', 'yes'], ['नहीं जी', 'no']]) chg('filler', i, e);
for (const [i, e] of [['बदला नहीं है', 'no'], ['नहीं बदला है', 'no'], ['कोई बदलाव नहीं', 'no'], ['पता नहीं बदला', 'no'], ['मोबाइल नहीं बदला, पता भी वही', 'no'], ['नहीं, सब पुराना है', 'no'], ['बदला तो नहीं', 'no'], ['नहीं हुआ', 'no'], ['ऐसा नहीं है', 'no'], ['कुछ भी नहीं बदला', 'no']]) chg('negation', i, e);
for (const [i, e] of [['बदला तो है हाँ', 'yes'], ['बदल गया है पता', 'yes'], ['पता बदला है', 'yes'], ['मोबाइल बदला है', 'yes'], ['नंबर बदल गया', 'yes'], ['है बदला', 'yes'], ['वही है सब', 'no'], ['पुराना ही है', 'no'], ['घर बदल लिया है', 'yes'], ['नया नंबर है', 'yes']]) chg('out-of-order', i, e);
for (const [i, e, hi] of [['yes', 'yes', 'हाँ'], ['no', 'no', 'नहीं'], ['nahi', 'no', 'नहीं'], ['haan', 'yes', 'हाँ'], ['no change', 'no', 'कोई बदलाव नहीं'], ['yes changed', 'yes', 'हाँ बदला'], ['नो चेंज', 'no'], ['चेंज हुआ है', 'yes'], ['ओके हाँ', 'yes'], ['same है', 'no']]) chg('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [['हाँ... नहीं नहीं, कुछ नहीं बदला', 'no'], ['नहीं, अरे हाँ, मोबाइल बदला है', 'yes'], ['हाँ, सॉरी, नहीं', 'no'], ['नहीं, मतलब हाँ', 'yes'], ['नहीं, नहीं', 'no'], ['हाँ, हाँ', 'yes'], ['नहीं... रुकिए, हाँ बदला है', 'yes'], ['हाँ, गलती से बोला, नहीं', 'no'], ['नहीं, पर नंबर नया है', 'yes'], ['हाँ, मतलब पता वही है', RE_ASK]]) chg('correction', i, e);
for (const [i, e] of [['पता नहीं', RE_ASK], ['हाँ नहीं', RE_ASK], ['जी', 'yes'], ['याद नहीं', RE_ASK], ['मोबाइल बदला है, पता वही', 'yes'], ['पता नहीं बदला पर मोबाइल नया है', 'yes'], ['क्या?', RE_ASK], ['शायद', RE_ASK], ['बेटे से पूछना पड़ेगा', RE_ASK], ['पता वही, नंबर नया', 'yes'], ['ठीक है', RE_ASK], ['मालूम नहीं', RE_ASK]]) chg('tricky', i, e);
for (const [i, e] of [['पता बदला और मोबाइल भी', 'yes'], ['पता वही, मोबाइल वही', 'no'], ['हाँ, नया पता सीतापुर', 'yes'], ['हाँ, मोबाइल 9876543210 है', 'yes'], ['नहीं, सब पुराना, मोबाइल भी', 'no'], ['हाँ, घर बदला दो साल पहले', 'yes'], ['नहीं, उसी घर में हूँ', 'no'], ['हाँ, बेटे के पास आ गए', 'yes'], ['नहीं, तीस साल से वहीं', 'no'], ['हाँ, पता भी और फ़ोन भी', 'yes']]) chg('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// One-sentence address (said at the house question): every part found, in the permanent address
const sent = (tags, input, expected, extra) => add('address_sentence', tags, input, expected, extra);
for (const [i, e] of [
  ['मकान नंबर 12 राम मंदिर के पास सीतापुर उत्तर प्रदेश 261001', { p_house: '12', p_landmark: 'NEAR RAM MANDIR', p_city: 'SITAPUR', p_state: 'UTTAR PRADESH', p_pin: '261001' }],
  ['घर नंबर 414 गाँव बलेवा', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['मकान नंबर 7 गली नंबर 3 लखनऊ', { p_house: '7', p_gali: 'GALI NO 3', p_city: 'LUCKNOW' }],
  ['मकान नंबर 25 शिवाजी नगर पुणे महाराष्ट्र 411005', { p_house: '25', p_city: 'SHIVAJI NAGAR PUNE', p_state: 'MAHARASHTRA', p_pin: '411005' }],
  ['घर नंबर 9 मोहल्ला काज़ीपुरा बहराइच', { p_house: '9', p_gali: 'MOHALLA KAZIPURA', p_city: 'BAHRAICH' }],
  ['मकान नंबर 101 स्टेशन रोड कानपुर 208001', { p_house: '101', p_city: 'STATION ROAD KANPUR', p_pin: '208001' }],
  ['गाँव रामपुर जिला सीतापुर', { p_city: 'VILLAGE RAMPUR' }],
  ['मकान नंबर 56 वार्ड नंबर 4 हरदोई उत्तर प्रदेश', { p_house: '56', p_gali: 'WARD NO 4', p_city: 'HARDOI', p_state: 'UTTAR PRADESH' }],
  ['घर नंबर 3 पोस्ट ऑफिस के सामने जयपुर राजस्थान', { p_house: '3', p_landmark: 'OPPOSITE POST OFFICE', p_city: 'JAIPUR', p_state: 'RAJASTHAN' }],
  ['मकान नंबर 18 गाँव मझौली बिहार 841001', { p_house: '18', p_city: 'VILLAGE MAJHAULI', p_state: 'BIHAR', p_pin: '841001' }],
]) sent('clean', i, e);
for (const [i, e] of [
  ['जी हमारा मकान नंबर 12 है, राम मंदिर के पास, सीतापुर में', { p_house: '12', p_landmark: 'NEAR RAM MANDIR', p_city: 'SITAPUR' }],
  ['गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है', { p_house: '414', p_gali: null, p_city: 'VILLAGE BALEVA' }],
  ['हम रहते हैं घर नंबर 7 में, गाँव रामपुर', { p_house: '7', p_city: 'VILLAGE RAMPUR' }],
  ['जी पता है मकान नंबर 25, लखनऊ, उत्तर प्रदेश', { p_house: '25', p_city: 'LUCKNOW', p_state: 'UTTAR PRADESH' }],
  ['अच्छा तो मकान नंबर 9 है जी, गली नंबर 2', { p_house: '9', p_gali: 'GALI NO 2' }],
  ['हमारा घर तो गाँव बलेवा में है, मकान नंबर 414', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['जी लिखिए मकान नंबर 33 सीतापुर', { p_house: '33', p_city: 'SITAPUR' }],
  ['मेरा पता है घर नंबर 5, मोहल्ला किला, बरेली', { p_house: '5', p_gali: 'MOHALLA KILA', p_city: 'BAREILLY' }],
  ['हाँ जी, मकान नंबर 101, कानपुर', { p_house: '101', p_city: 'KANPUR' }],
  ['जी वो मकान नंबर 6 है, थाने के पीछे, हरदोई', { p_house: '6', p_landmark: 'BEHIND THANE', p_city: 'HARDOI' }],
]) sent('filler', i, e);
for (const [i, e] of [
  ['गली नहीं है, गाँव बलेवा, मकान नंबर 414', { p_house: '414', p_gali: null, p_city: 'VILLAGE BALEVA' }],
  ['मकान नंबर नहीं है, गाँव रामपुर', { p_house: null, p_city: 'VILLAGE RAMPUR' }],
  ['मकान नंबर 12, गली नहीं है, सीतापुर', { p_house: '12', p_gali: null, p_city: 'SITAPUR' }],
  ['लखनऊ नहीं, कानपुर, मकान नंबर 7', { p_house: '7', p_city: 'KANPUR' }],
  ['मकान नंबर 21 नहीं 12, सीतापुर', { p_house: '12', p_city: 'SITAPUR' }],
  ['कोई गली नहीं, घर नंबर 3, गाँव मझौली', { p_house: '3', p_gali: null, p_city: 'VILLAGE MAJHAULI' }],
  ['घर का नंबर नहीं है, मंदिर के पास, गाँव बलेवा', { p_house: null, p_landmark: 'NEAR MANDIR', p_city: 'VILLAGE BALEVA' }],
  ['गली वली कुछ नहीं, गाँव है रामपुर', { p_gali: null, p_city: 'VILLAGE RAMPUR' }],
  ['पिन कोड याद नहीं, मकान नंबर 9 लखनऊ', { p_house: '9', p_city: 'LUCKNOW' }],
  ['मकान नंबर 56, लैंडमार्क नहीं है, हरदोई', { p_house: '56', p_landmark: null, p_city: 'HARDOI' }],
]) sent('negation', i, e);
for (const [i, e] of [
  ['गाँव बलेवा, घर नंबर 414', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['सीतापुर, राम मंदिर के पास, मकान नंबर 12', { p_house: '12', p_landmark: 'NEAR RAM MANDIR', p_city: 'SITAPUR' }],
  ['उत्तर प्रदेश, लखनऊ, मकान नंबर 25', { p_house: '25', p_city: 'LUCKNOW', p_state: 'UTTAR PRADESH' }],
  ['261001 सीतापुर मकान नंबर 12', { p_house: '12', p_city: 'SITAPUR', p_pin: '261001' }],
  ['जिला सीतापुर, गाँव रामपुर, मकान नंबर 7', { p_house: '7', p_city: 'VILLAGE RAMPUR' }],
  ['गली नंबर 3, मकान नंबर 7, लखनऊ', { p_house: '7', p_gali: 'GALI NO 3', p_city: 'LUCKNOW' }],
  ['बिहार, गाँव मझौली, घर नंबर 18', { p_house: '18', p_city: 'VILLAGE MAJHAULI', p_state: 'BIHAR' }],
  ['पोस्ट ऑफिस के सामने, घर नंबर 3, जयपुर', { p_house: '3', p_landmark: 'OPPOSITE POST OFFICE', p_city: 'JAIPUR' }],
  ['मोहल्ला काज़ीपुरा, घर नंबर 9, बहराइच', { p_house: '9', p_gali: 'MOHALLA KAZIPURA', p_city: 'BAHRAICH' }],
  ['कानपुर 208001, मकान नंबर 101', { p_house: '101', p_city: 'KANPUR', p_pin: '208001' }],
]) sent('out-of-order', i, e);
for (const [i, e] of [
  ['मकान नंबर चार सौ चौदह गाँव बलेवा', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['मकान नंबर बारह राम मंदिर के पास सीतापुर पिन दो छह एक शून्य शून्य एक', { p_house: '12', p_landmark: 'NEAR RAM MANDIR', p_city: 'SITAPUR', p_pin: '261001' }],
  ['घर नंबर सात गली नंबर तीन लखनऊ', { p_house: '7', p_gali: 'GALI NO 3', p_city: 'LUCKNOW' }],
  ['मकान नंबर पच्चीस पुणे पिन चार एक एक शून्य शून्य पांच', { p_house: '25', p_city: 'PUNE', p_pin: '411005' }],
  ['घर नंबर नौ वार्ड नंबर चार हरदोई', { p_house: '9', p_gali: 'WARD NO 4', p_city: 'HARDOI' }],
  ['मकान नंबर एक सौ एक कानपुर', { p_house: '101', p_city: 'KANPUR' }],
  ['मकान नंबर छप्पन सीतापुर', { p_house: '56', p_city: 'SITAPUR' }],
  ['घर नंबर तीन गाँव रामपुर', { p_house: '3', p_city: 'VILLAGE RAMPUR' }],
  ['मकान नंबर अठारह गाँव मझौली', { p_house: '18', p_city: 'VILLAGE MAJHAULI' }],
  ['घर नंबर बाईस, गली नंबर पांच, बरेली', { p_house: '22', p_gali: 'GALI NO 5', p_city: 'BAREILLY' }],
]) sent('number-words', i, e);
for (const [i, e, hi] of [
  ['house number 12 near Ram Mandir Sitapur', { p_house: '12', p_landmark: 'NEAR RAM MANDIR', p_city: 'SITAPUR' }, 'मकान नंबर 12 राम मंदिर के पास सीतापुर'],
  ['हाउस नंबर 414 विलेज बलेवा', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['house no 7 gali number 3 Lucknow', { p_house: '7', p_gali: 'GALI NO 3', p_city: 'LUCKNOW' }, 'मकान नंबर 7 गली नंबर 3 लखनऊ'],
  ['मकान नंबर 25 near post office Jaipur', { p_house: '25', p_landmark: 'NEAR POST OFFICE', p_city: 'JAIPUR' }],
  ['house number 9 ward number 4 Hardoi UP', { p_house: '9', p_gali: 'WARD NO 4', p_city: 'HARDOI', p_state: 'UTTAR PRADESH' }, 'मकान नंबर 9 वार्ड नंबर 4 हरदोई यूपी'],
  ['हाउस नंबर 101 स्टेशन रोड कानपुर', { p_house: '101', p_city: 'STATION ROAD KANPUR' }],
  ['village Rampur district Sitapur', { p_city: 'VILLAGE RAMPUR' }, 'गाँव रामपुर जिला सीतापुर'],
  ['मकान नंबर 56 opposite थाना हरदोई', { p_house: '56', p_landmark: 'OPPOSITE THANA', p_city: 'HARDOI' }],
  ['house 18 village Majhauli Bihar', { p_house: '18', p_city: 'VILLAGE MAJHAULI', p_state: 'BIHAR' }, 'मकान 18 गाँव मझौली बिहार'],
  ['हाउस नंबर 3 पिन कोड 261001', { p_house: '3', p_pin: '261001' }],
]) sent('hinglish', i, e, hi ? { heard_hi: hi } : undefined);
for (const [i, e] of [
  ['मकान नंबर 12, नहीं 21, सीतापुर', { p_house: '21', p_city: 'SITAPUR' }],
  ['गाँव बलेवा, सॉरी, गाँव बेलवा, घर नंबर 414', { p_house: '414', p_city: 'VILLAGE BELWA' }],
  ['मकान नंबर 7... मतलब 17, लखनऊ', { p_house: '17', p_city: 'LUCKNOW' }],
  ['घर नंबर 3, गली नंबर 2, नहीं नहीं गली नंबर 4', { p_house: '3', p_gali: 'GALI NO 4' }],
  ['सीतापुर, नहीं, लखीमपुर, मकान नंबर 9', { p_house: '9', p_city: 'LAKHIMPUR' }],
  ['मकान नंबर 25, गलती से, 52, कानपुर', { p_house: '52', p_city: 'KANPUR' }],
  ['पिन 261001, नहीं 261002, मकान नंबर 12', { p_house: '12', p_pin: '261002' }],
  ['गाँव रामपुर, अरे नहीं, गाँव रामनगर, मकान नंबर 5', { p_house: '5', p_city: 'VILLAGE RAMNAGAR' }],
  ['मकान नंबर 101, हाँ 101, कानपुर', { p_house: '101', p_city: 'KANPUR' }],
  ['मंदिर के पास, नहीं, मस्जिद के पास, घर नंबर 6', { p_house: '6', p_landmark: 'NEAR MASJID' }],
]) sent('correction', i, e);
for (const [i, e] of [
  ['पीपल के पेड़ वाला घर', RE_ASK],
  ['वही पुराना पता', RE_ASK],
  ['पता नहीं', RE_ASK],
  ['मकान नंबर 12 बी सीतापुर', { p_house: '12B', p_city: 'SITAPUR' }],
  ['मकान नंबर 12/3 लखनऊ', { p_house: '12/3', p_city: 'LUCKNOW' }],
  ['दिल्ली, मकान नंबर 40', { p_house: '40', p_city: 'DELHI' }],
  ['प्रधान जी के घर के पास, गाँव बलेवा', { p_landmark: 'NEAR PRADHAN JI KE GHAR', p_city: 'VILLAGE BALEVA' }],
  ['सीतापुर', { p_city: 'SITAPUR' }],
  ['हाँ', RE_ASK],
  ['बस स्टैंड के सामने, बहराइच', { p_landmark: 'OPPOSITE BUS STAND', p_city: 'BAHRAICH' }],
  ['मकान नंबर 12, फ्लैट नंबर 3', RE_ASK],
  ['गाँव बलेवा पोस्ट महमूदाबाद जिला सीतापुर', { p_city: 'VILLAGE BALEVA' }],
]) sent('tricky', i, e);
for (const [i, e] of [
  ['मकान नंबर 12 सीतापुर, और मोबाइल 9876543210', { p_house: '12', p_city: 'SITAPUR' }],
  ['घर नंबर 414 गाँव बलेवा, पहले रामपुर में थे', { p_house: '414', p_city: 'VILLAGE BALEVA' }],
  ['मकान नंबर 7 लखनऊ, बेटे के साथ रहते हैं', { p_house: '7', p_city: 'LUCKNOW' }],
  ['मकान नंबर 25 कानपुर, पुराना पता सीतापुर था', { p_house: '25', p_city: 'KANPUR' }],
  ['घर नंबर 9 हरदोई, किराये का है', { p_house: '9', p_city: 'HARDOI' }],
  ['मकान नंबर 3 जयपुर, दो साल से', { p_house: '3', p_city: 'JAIPUR' }],
  ['गाँव मझौली, घर नंबर 18, खेती भी वहीं है', { p_house: '18', p_city: 'VILLAGE MAJHAULI' }],
  ['मकान नंबर 101 कानपुर, फ़ोन नंबर वही है', { p_house: '101', p_city: 'KANPUR' }],
  ['घर नंबर 6 बरेली, पत्नी के नाम पर', { p_house: '6', p_city: 'BAREILLY' }],
  ['मकान नंबर 56 हरदोई और दूसरा घर लखनऊ में', { p_house: '56', p_city: 'HARDOI' }],
]) sent('multi-answer', i, e);

// ---------------------------------------------------------------------------------------------------------
// Address parts, each asked on its own question
const part = (field, tags, input, expected, extra) => add(field, tags, input, typeof expected === 'string' || expected === null ? { [field]: expected } : expected, extra);
// house
for (const [i, e] of [['12', '12'], ['मकान नंबर 414', '414'], ['घर नंबर 7', '7'], ['101', '101'], ['मकान नंबर 25', '25'], ['नंबर 9', '9'], ['56', '56'], ['घर नंबर 3', '3'], ['18', '18'], ['मकान नंबर 33', '33']]) part('p_house', 'clean', i, e);
for (const [i, e] of [['बारह', '12'], ['चार सौ चौदह', '414'], ['सात', '7'], ['एक सौ एक', '101'], ['पच्चीस', '25'], ['मकान नंबर नौ', '9'], ['छप्पन', '56'], ['घर नंबर तीन', '3'], ['अठारह', '18'], ['तैंतीस', '33']]) part('p_house', 'number-words', i, e);
for (const [i, e] of [['नहीं है', null], ['मकान नंबर नहीं है', null], ['कोई नंबर नहीं', null], ['नंबर नहीं पड़ा', null], ['21 नहीं, 12', '12'], ['नहीं, 414', '414'], ['नंबर तो नहीं है जी', null], ['नहीं पता', RE_ASK], ['घर का नंबर नहीं, बस गाँव', null], ['7 नहीं 17', '17']]) part('p_house', 'negation', i, e);
// gali
for (const [i, e] of [['गली नंबर 3', 'GALI NO 3'], ['मोहल्ला काज़ीपुरा', 'MOHALLA KAZIPURA'], ['वार्ड नंबर 4', 'WARD NO 4'], ['गली नंबर 12', 'GALI NO 12'], ['मोहल्ला किला', 'MOHALLA KILA'], ['लेन नंबर 2', 'LANE NO 2'], ['गली नंबर 5', 'GALI NO 5'], ['वार्ड नंबर 11', 'WARD NO 11'], ['मोहल्ला गंज', 'MOHALLA GANJ'], ['गली नंबर 1', 'GALI NO 1']]) part('p_gali', 'clean', i, e);
for (const [i, e] of [['नहीं है', null], ['गली नहीं है', null], ['कोई गली नहीं', null], ['नहीं', null], ['गली वली नहीं है जी', null], ['गली नंबर 3 नहीं, 4', 'GALI NO 4'], ['गली नहीं, मोहल्ला किला', 'MOHALLA KILA'], ['ऐसा कुछ नहीं है', null], ['पता नहीं', RE_ASK], ['मोहल्ला नहीं, वार्ड नंबर 4', 'WARD NO 4']]) part('p_gali', 'negation', i, e);
// landmark
for (const [i, e] of [['राम मंदिर के पास', 'NEAR RAM MANDIR'], ['पोस्ट ऑफिस के सामने', 'OPPOSITE POST OFFICE'], ['थाने के पीछे', 'BEHIND THANE'], ['मस्जिद के पास', 'NEAR MASJID'], ['स्कूल के सामने', 'OPPOSITE SCHOOL'], ['बस स्टैंड के पास', 'NEAR BUS STAND'], ['पानी की टंकी के पास', 'NEAR PANI KI TANKI'], ['हनुमान मंदिर के पीछे', 'BEHIND HANUMAN MANDIR'], ['अस्पताल के सामने', 'OPPOSITE ASPATAL'], ['पंचायत भवन के पास', 'NEAR PANCHAYAT BHAVAN']]) part('p_landmark', 'clean', i, e);
for (const [i, e] of [['जी राम मंदिर के पास है', 'NEAR RAM MANDIR'], ['वो पोस्ट ऑफिस के सामने', 'OPPOSITE POST OFFICE'], ['अरे थाने के पीछे ही', 'BEHIND THANE'], ['जी हमारा घर मस्जिद के पास है', 'NEAR MASJID'], ['बस स्कूल के सामने जी', 'OPPOSITE SCHOOL'], ['जी, बस स्टैंड के पास', 'NEAR BUS STAND'], ['हाँ जी, पानी की टंकी के पास', 'NEAR PANI KI TANKI'], ['अच्छा, हनुमान मंदिर के पीछे', 'BEHIND HANUMAN MANDIR'], ['जी वो अस्पताल के सामने', 'OPPOSITE ASPATAL'], ['जी पंचायत भवन के पास पड़ता है', 'NEAR PANCHAYAT BHAVAN']]) part('p_landmark', 'filler', i, e);
// city
for (const [i, e] of [['सीतापुर', 'SITAPUR'], ['लखनऊ', 'LUCKNOW'], ['गाँव बलेवा', 'VILLAGE BALEVA'], ['कानपुर', 'KANPUR'], ['हरदोई', 'HARDOI'], ['गाँव रामपुर', 'VILLAGE RAMPUR'], ['बहराइच', 'BAHRAICH'], ['जयपुर', 'JAIPUR'], ['बरेली', 'BAREILLY'], ['गाँव मझौली', 'VILLAGE MAJHAULI'], ['मेरठ', 'MEERUT'], ['गोरखपुर', 'GORAKHPUR']]) part('p_city', 'clean', i, e);
for (const [i, e] of [['जी सीतापुर में रहते हैं', 'SITAPUR'], ['हमारा गाँव बलेवा है', 'VILLAGE BALEVA'], ['जी लखनऊ', 'LUCKNOW'], ['शहर कानपुर', 'KANPUR'], ['अच्छा, हरदोई', 'HARDOI'], ['जी गाँव रामपुर में', 'VILLAGE RAMPUR'], ['हम बहराइच के हैं', 'BAHRAICH'], ['जी जयपुर शहर', 'JAIPUR'], ['बरेली में जी', 'BAREILLY'], ['हमारा तो गाँव मझौली', 'VILLAGE MAJHAULI']]) part('p_city', 'filler', i, e);
for (const [i, e, hi] of [['Sitapur', 'SITAPUR', 'सीतापुर'], ['Lucknow', 'LUCKNOW', 'लखनऊ'], ['village Baleva', 'VILLAGE BALEVA', 'गाँव बलेवा'], ['Kanpur city', 'KANPUR', 'कानपुर शहर'], ['Hardoi', 'HARDOI', 'हरदोई'], ['विलेज रामपुर', 'VILLAGE RAMPUR'], ['Bahraich', 'BAHRAICH', 'बहराइच'], ['जयपुर city', 'JAIPUR'], ['Bareilly', 'BAREILLY', 'बरेली'], ['Meerut', 'MEERUT', 'मेरठ']]) part('p_city', 'hinglish', i, e, hi ? { heard_hi: hi } : undefined);
// state
for (const [i, e] of [['उत्तर प्रदेश', 'UTTAR PRADESH'], ['यूपी', 'UTTAR PRADESH'], ['बिहार', 'BIHAR'], ['राजस्थान', 'RAJASTHAN'], ['मध्य प्रदेश', 'MADHYA PRADESH'], ['दिल्ली', 'DELHI'], ['महाराष्ट्र', 'MAHARASHTRA'], ['पंजाब', 'PUNJAB'], ['हरियाणा', 'HARYANA'], ['उत्तराखंड', 'UTTARAKHAND'], ['एमपी', 'MADHYA PRADESH'], ['पश्चिम बंगाल', 'WEST BENGAL']]) part('p_state', 'clean', i, e);
for (const [i, e, hi] of [['UP', 'UTTAR PRADESH', 'यूपी'], ['Uttar Pradesh', 'UTTAR PRADESH', 'उत्तर प्रदेश'], ['Bihar', 'BIHAR', 'बिहार'], ['MP', 'MADHYA PRADESH', 'एमपी'], ['Delhi', 'DELHI', 'दिल्ली'], ['यू पी', 'UTTAR PRADESH'], ['Rajasthan', 'RAJASTHAN', 'राजस्थान'], ['West Bengal', 'WEST BENGAL', 'पश्चिम बंगाल'], ['Punjab', 'PUNJAB', 'पंजाब'], ['स्टेट यूपी', 'UTTAR PRADESH']]) part('p_state', 'hinglish', i, e, hi ? { heard_hi: hi } : undefined);
// pin
for (const [i, e] of [['261001', '261001'], ['226001', '226001'], ['208001', '208001'], ['302001', '302001'], ['241001', '241001'], ['271801', '271801'], ['243001', '243001'], ['250001', '250001'], ['273001', '273001'], ['841001', '841001']]) part('p_pin', 'clean', i, e);
for (const [i, e] of [['दो छह एक शून्य शून्य एक', '261001'], ['दो दो छह शून्य शून्य एक', '226001'], ['दो शून्य आठ शून्य शून्य एक', '208001'], ['तीन शून्य दो शून्य शून्य एक', '302001'], ['दो चार एक शून्य शून्य एक', '241001'], ['दो सात एक आठ शून्य एक', '271801'], ['two six one zero zero one', '261001'], ['दो छह एक, शून्य शून्य एक', '261001'], ['छब्बीस दस शून्य एक', '261001'], ['दो छह एक डबल ज़ीरो एक', '261001']]) part('p_pin', 'number-words', i, e);
for (const [i, e] of [['26100', RE_ASK], ['2610011', RE_ASK], ['061001', RE_ASK], ['पिन कोड याद नहीं', RE_ASK], ['पिन कोड 261001', '261001'], ['सीतापुर का पिन', RE_ASK], ['261 001', '261001'], ['मोबाइल 9876543210', RE_ASK], ['दो छह एक', RE_ASK], ['पिन है जी 261001', '261001']]) part('p_pin', 'tricky', i, e);

// ---------------------------------------------------------------------------------------------------------
// Sample each cell down to PER_CELL, number the cases, write the file.
const byCell = new Map();
for (const c of cases) {
  const key = `${c.field}|${c.tags[0]}`;
  if (!byCell.has(key)) byCell.set(key, []);
  byCell.get(key).push(c);
}
const out = [];
for (const [key, list] of byCell) {
  const kept = list.length > PER_CELL ? pick(list, PER_CELL) : list;
  for (const c of kept) out.push(c);
  if (list.length < 10) console.warn(`cell ${key} has only ${list.length} cases`);
}
const lines = out.map((c, i) => {
  const { field, input, expected, tags, ...extra } = c;
  const clean = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined));
  return JSON.stringify({ id: `gen-${String(i + 1).padStart(4, '0')}`, field, input, expected, ...clean, tags, source: 'generated' });
});
const target = new URL('./cases/generated.jsonl', import.meta.url);
// The owner prunes this file by hand; never overwrite those edits by accident.
if (existsSync(target) && !process.argv.includes('--force')) {
  console.error('evals/cases/generated.jsonl exists (maybe pruned by hand). Re-run with --force to overwrite it.');
  process.exit(1);
}
writeFileSync(target, lines.join('\n') + '\n');
console.log(`${lines.length} generated cases in ${byCell.size} cells -> evals/cases/generated.jsonl`);
