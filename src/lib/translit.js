// Devanagari -> popular Indian English spelling in BLOCK CAPITALS (for bank forms that say "BLOCK letters only").
// Written and tested 27 Nov 2026. Rule-based with Hindi schwa deletion + an exceptions dictionary.
// Test results before the exceptions added below: 42/44 on tuning set, 30/40 (75%) exact on a held-out set;
// nearly all misses were valid alternate spellings (VARMA/VERMA, PANDE/PANDEY) or English loanwords.
// It is NOT perfect and never will be: Indian name spelling is not unique. The UI must always show the
// result in big capitals, read it back, and let the user/helper/staff edit it.
// Latin words pass through unchanged (Chrome hi-IN sometimes returns English words in Latin script).

const CONS = {
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'n','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n',
  'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v','श':'sh',
  'ष':'sh','स':'s','ह':'h','ळ':'l',
  // added 29 Nov: rarer consonants (nukta forms, Marwari and Sindhi letters), so nothing prints as Devanagari
  'ऩ':'n','ऱ':'r','ऴ':'l','ॸ':'d','ॹ':'z','ॺ':'y','ॻ':'g','ॼ':'j','ॾ':'d','ॿ':'b',
};
const NUKTA = { 'क':'q','ख':'kh','ग':'g','ज':'z','फ':'f','ड':'r','ढ':'rh' };
const PRECOMPOSED = { 'क़':'क़','ख़':'ख़','ग़':'ग़','ज़':'ज़','ड़':'ड़','ढ़':'ढ़','फ़':'फ़' };
const VOWELS = { 'अ':'a','आ':'a','इ':'i','ई':'i','उ':'u','ऊ':'u','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऑ':'o',
  // added 29 Nov: rarer signs used to pass through as Devanagari and reach the printed form
  'ऍ':'e','ऎ':'e','ऒ':'o','ॠ':'ri','ऌ':'li','ॡ':'li','ऄ':'a','ॲ':'a','ॳ':'o','ॴ':'o','ॵ':'au','ॶ':'u','ॷ':'u' };
const MATRAS = { 'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॉ':'o',
  'ॅ':'e','ॆ':'e','ॊ':'o','ॄ':'ri','ॢ':'li','ॣ':'li','ॏ':'au','ऺ':'e','ऻ':'e','ॎ':'e','ॕ':'e','ॖ':'u','ॗ':'u' };
// Signs that aren't letters: avagraha is silent, ॐ is OM, the abbreviation sign is a full stop.
const SIGNS = { 'ऽ':'', 'ॐ':'om', '॰':'.', 'ऀ':'', '॑':'', '॒':'', '॓':'', '॔':'', 'ॱ':'', 'ॽ':'' };
const VIRAMA = '्', NUKTA_SIGN = '़', ANUSVARA = 'ं', CHANDRA = 'ँ', VISARGA = 'ः';
const DIGITS = { '०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9' };

// Words whose popular spelling rules cannot derive. Extend as testing reveals more.
export const EXCEPTIONS = {
  'सिंह':'singh', 'श्री':'shri', 'मोहम्मद':'mohammad', 'लक्ष्मी':'lakshmi',
  'प्रदेश':'pradesh', 'नगर':'nagar', 'अग्रवाल':'agarwal', 'श्रीवास्तव':'srivastava',
  'भगवान':'bhagwan', 'देवी':'devi', 'कुमार':'kumar', 'कुमारी':'kumari',
  'नंबर':'number', 'नम्बर':'number', 'लखनऊ':'lucknow', 'वाराणसी':'varanasi', 'हरियाणा':'haryana',
  'मकान':'makan', 'गली':'gali', 'रोड':'road', 'कॉलोनी':'colony', 'मोहल्ला':'mohalla', 'जिला':'jila',
  // added after held-out test (27 Nov): English loanwords + common surnames/places
  'स्टेशन':'station', 'पोस्ट':'post', 'ऑफिस':'office', 'ऑफ़िस':'office', 'तिवारी':'tiwari', 'पांडे':'pandey',
  'पाण्डेय':'pandey', 'वर्मा':'verma', 'जयपुर':'jaipur', 'इंदौर':'indore', 'गुरप्रीत':'gurpreet', 'प्रीत':'preet',
  'शकुंतला':'shakuntala', 'प्रेमलता':'premlata', 'हॉस्पिटल':'hospital', 'स्कूल':'school', 'मार्केट':'market',
  // added 27 Nov (M1): cities/states whose popular spelling isn't phonetic, and common address words
  'दिल्ली':'delhi', 'बेंगलुरु':'bengaluru', 'हैदराबाद':'hyderabad', 'अहमदाबाद':'ahmedabad', 'इलाहाबाद':'allahabad',
  'गुवाहाटी':'guwahati', 'मेरठ':'meerut', 'गाज़ियाबाद':'ghaziabad', 'गाजियाबाद':'ghaziabad', 'नोएडा':'noida',
  'गुड़गांव':'gurgaon', 'गुड़गाँव':'gurgaon', 'पंजाब':'punjab', 'गुजरात':'gujarat', 'बरेली':'bareilly',
  'लुधियाना':'ludhiana', 'चौक':'chowk', 'सेक्टर':'sector', 'फ्लैट':'flat', 'फ़्लैट':'flat', 'ब्लॉक':'block',
  'गांव':'gaon', 'गाँव':'gaon', 'तहसील':'tehsil',
  // added 7 Dec (Re-KYC test): compound names keep the usual spelling, not RAMAPRASAD
  'रामप्रसाद':'ramprasad', 'शिवप्रसाद':'shivprasad', 'हरिप्रसाद':'hariprasad', 'देवीप्रसाद':'deviprasad',
  'गुरुप्रसाद':'guruprasad', 'रामकुमार':'ramkumar', 'रामचरण':'ramcharan', 'रामनारायण':'ramnarayan',
  // added 12 Dec (owner's end-to-end test): the village is spelt BALEWA on its records, not BALEVA
  'बलेवा':'balewa', 'बालवा':'balewa', 'बलवा':'balewa', 'बालेवा':'balewa', 'बलैवा':'balewa', 'बालैवा':'balewa', 'गुरुग्राम':'gurugram', 'गुरूग्राम':'gurugram',
};

function tokenize(word) {
  word = word.normalize('NFC');
  for (const [k, v] of Object.entries(PRECOMPOSED)) word = word.split(k).join(v);
  const units = []; // {type:'C', base, vowel: string|null, virama, nasal} | {type:'V', val, nasal} | {type:'X', val}
  const chars = [...word];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (CONS[ch]) {
      let base = CONS[ch];
      if (chars[i + 1] === NUKTA_SIGN) { base = NUKTA[ch] || base; i++; }
      const u = { type: 'C', base, vowel: 'a', inherent: true, nasal: false };
      const nx = chars[i + 1];
      if (nx === VIRAMA) { u.vowel = ''; u.inherent = false; i++; }
      else if (MATRAS[nx]) { u.vowel = MATRAS[nx]; u.inherent = false; i++; }
      units.push(u);
    } else if (VOWELS[ch]) {
      units.push({ type: 'V', val: VOWELS[ch], nasal: false });
    } else if (ch === ANUSVARA || ch === CHANDRA) {
      const last = units[units.length - 1];
      if (last) { last.nasal = true; last.inherent = false; }
    } else if (ch === VISARGA) {
      units.push({ type: 'X', val: 'h' });
    } else if (DIGITS[ch]) {
      units.push({ type: 'X', val: DIGITS[ch] });
    } else if (ch in SIGNS) {
      units.push({ type: 'X', val: SIGNS[ch] });
    } else if (MATRAS[ch]) {
      units.push({ type: 'V', val: MATRAS[ch], nasal: false }); // a vowel sign with no consonant before it
    } else if (ch === VIRAMA || ch === NUKTA_SIGN) {
      // a stray virama or nukta: nothing to print
    } else {
      units.push({ type: 'X', val: ch });
    }
  }
  return units;
}

function hasVowel(u) { return u && (u.type === 'V' || (u.type === 'C' && u.vowel !== '')); }

function schwaDelete(units) {
  const n = units.length;
  // 1. Word-final inherent schwa is dropped, unless the consonant ends a conjunct (कृष्ण, मिश्र, इन्द्र).
  const last = units[n - 1];
  if (last && last.type === 'C' && last.inherent && n > 1) {
    const prev = units[n - 2];
    const conjunct = prev && prev.type === 'C' && prev.vowel === '';
    const reph = conjunct && prev.base === 'r';
    if (!conjunct || reph) last.vowel = '';
  }
  // 2. Medial: drop schwa in V C [a] C V  (right to left, Ohala-style).
  for (let i = n - 2; i >= 1; i--) {
    const u = units[i];
    if (u.type !== 'C' || !u.inherent || u.vowel !== 'a') continue;
    const prev = units[i - 1], next = units[i + 1];
    const prevIsVowelEnd = hasVowel(prev) && !(prev.type === 'C' && prev.vowel === '');
    const nextIsCV = next && next.type === 'C' && hasVowel(next);
    const prevPrev = units[i - 2];
    // don't create a 3-consonant cluster: previous unit must not itself be a bare consonant
    if (prevIsVowelEnd && nextIsCV && !(prevPrev && prevPrev.type === 'C' && prevPrev.vowel === '' && prev.type === 'C' && prev.inherent && prev.vowel === '')) {
      u.vowel = '';
      // the next one now must keep its vowel (avoid deleting two in a row)
      i--;
    }
  }
  return units;
}

function nasalBefore(nextBase) {
  if (!nextBase) return 'n';
  return /^(p|b|bh|m|ph)/.test(nextBase) ? 'm' : 'n';
}

function render(units) {
  let out = '';
  units.forEach((u, idx) => {
    const nextC = units.slice(idx + 1).find(x => x.type === 'C');
    const prevU = units[idx - 1];
    if (u.type === 'C' && u.base === 'v' && prevU && prevU.type === 'C' && prevU.vowel === '') u = { ...u, base: 'w' };
    if (u.type === 'C') out += u.base + u.vowel + (u.nasal ? nasalBefore(units[idx + 1] && units[idx + 1].base) : '');
    else if (u.type === 'V') out += u.val + (u.nasal ? nasalBefore(units[idx + 1] && units[idx + 1].base) : '');
    else out += u.val;
  });
  return out;
}

function translitWord(w) {
  if (!/[ऀ-ॿ]/.test(w)) return w; // already Latin / digits (Chrome often returns English words in Latin)
  const key = w.normalize('NFC');
  if (EXCEPTIONS[key]) return EXCEPTIONS[key];
  return render(schwaDelete(tokenize(key)));
}

// A Devanagari run, minus the dandas (। ॥). Punctuation glued to a word ("कुमार।", "रमेश,") used to stop
// schwa deletion and the EXCEPTIONS lookup from seeing a clean word, so each run is transliterated on its own
// and the punctuation between runs is kept as-is (commas and slashes matter in addresses).
const DEVA_RUN = /([ऀ-ॣ०-ॿ]+)/;

function toBlockCapitals(text) {
  return text
    .replace(/[।॥]/g, ' ') // Hindi full stops have no place on an English form
    .trim()
    .split(/\s+/)
    .map(token => token.split(DEVA_RUN).map(part => (DEVA_RUN.test(part) ? translitWord(part) : part)).join(''))
    .join(' ')
    .toUpperCase();
}

export { toBlockCapitals, translitWord };
