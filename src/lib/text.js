// Shared text helpers for parsing what Chrome hears (numbers.js, commands.js, validators.js).
// Pure functions, no browser APIs.
//
// Chrome's hi-IN output, typed input and our word lists don't always agree on spelling:
// पांच/पाँच (anusvara vs chandrabindu), हज़ार/हजार (nukta or not), पंद्रह/पन्द्रह (anusvara vs half-न),
// precomposed vs decomposed nukta letters. `wordKey` folds all of these to one key, so every lookup table
// only needs one spelling per word. Keys are for matching only; never show them to the user.

const DEVANAGARI_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

/** Devanagari digits (०-९) to ASCII. */
export function toAsciiDigits(text) {
  return String(text ?? '').replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d]);
}

/**
 * Split text into words. Digit groups keep their internal separators ("1.5", "5,000", "1,50,000") so the
 * number parser can read them; everything else that isn't a letter or mark is a separator, including
 * ₹ - / and the danda. Letters glued to digits are split apart ("5000रुपये" -> "5000", "रुपये").
 */
export function words(text) {
  const clean = toAsciiDigits(text).normalize('NFC').replace(/[‌‍]/g, '');
  return clean.match(/\d+(?:[.,]\d+)*|[^\s\d।॥,.?!;:"'()[\]{}\-–—/\\₹+*&@#%=_|<>~`]+/gu) || [];
}

/** A spelling-insensitive key for one word. */
export function wordKey(word) {
  return String(word)
    .normalize('NFC') // also decomposes precomposed nukta letters (क़ ज़ ड़ फ़ …), which NFC excludes
    .toLowerCase()
    .replace(/़/g, '') // nukta
    .replace(/[ँं]/g, '') // chandrabindu, anusvara
    .replace(/[नम]्(?=[क-ह])/g, '') // half-न / half-म before a consonant (पन्द्रह = पंद्रह)
    .replace(/ः/g, '') // visarga (छः = छ)
    .replace(/ॉ/g, 'ो') // ॉ -> ो
    .replace(/ऑ/g, 'ओ'); // ऑ -> ओ
}

/** Words of `text` as keys, in order. */
export function wordKeys(text) {
  return words(text).map(wordKey);
}

/** Build a Map from key to value, from an object whose keys are space-separated spelling variants. */
export function keyTable(entries) {
  const table = new Map();
  for (const [spellings, value] of Object.entries(entries)) {
    for (const spelling of spellings.split(/\s+/).filter(Boolean)) {
      const key = wordKey(spelling);
      if (table.has(key) && table.get(key) !== value) {
        throw new Error(`keyTable: "${spelling}" maps to both ${table.get(key)} and ${value}`);
      }
      table.set(key, value);
    }
  }
  return table;
}

/** "RAMESH KUMAR" -> "Ramesh Kumar", for reading a name back in English. */
export function titleCase(caps) {
  return String(caps ?? '').toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, sep, letter) => sep + letter.toUpperCase());
}
