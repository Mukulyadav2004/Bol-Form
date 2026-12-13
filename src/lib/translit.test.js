// Run with vitest (or adapt). Cases verified on 27 Nov 2026.
import { describe, it, expect } from 'vitest';
import { toBlockCapitals } from './translit.js';

const cases = [
  ['रमेश कुमार','RAMESH KUMAR'],['सुनीता देवी','SUNITA DEVI'],['लक्ष्मी नारायण','LAKSHMI NARAYAN'],
  ['कृष्ण मोहन','KRISHNA MOHAN'],['राजेंद्र प्रसाद','RAJENDRA PRASAD'],['गीता शर्मा','GITA SHARMA'],
  ['मोहम्मद इरफ़ान','MOHAMMAD IRFAN'],['मुज़फ़्फ़रपुर','MUZAFFARPUR'],['संजय सिंह','SANJAY SINGH'],
  ['कमलेश','KAMLESH'],['जगदीश','JAGDISH'],['रामचंद्र','RAMCHANDRA'],['उत्तर प्रदेश','UTTAR PRADESH'],
  ['चंपा','CHAMPA'],['बलवंत','BALWANT'],['सरस्वती','SARASWATI'],['शिवाजी मार्ग','SHIVAJI MARG'],
  ['मकान नंबर 12','MAKAN NUMBER 12'],['लखनऊ','LUCKNOW'],['सुरेश yadav','SURESH YADAV'],
  ['सुमन','SUMAN'],['ओम प्रकाश','OM PRAKASH'],['रामेश्वर','RAMESHWAR'],['कैलाश','KAILASH'],
  ['सावित्री','SAVITRI'],['गोरखपुर','GORAKHPUR'],['धर्मेंद्र','DHARMENDRA'],['अब्दुल रहमान','ABDUL RAHMAN'],
  ['जसवंत','JASWANT'],['मिश्रा','MISHRA'],['कुशवाहा','KUSHWAHA'],['स्टेशन रोड','STATION ROAD'],
  ['पोस्ट ऑफिस','POST OFFICE'],['तिवारी','TIWARI'],['वर्मा','VERMA'],['गुरप्रीत कौर','GURPREET KAUR'],
];

describe('toBlockCapitals', () => {
  for (const [hi, en] of cases) it(`${hi} -> ${en}`, () => expect(toBlockCapitals(hi)).toBe(en));
});

// Added 27 Nov (M1). Before the fix: 'रमेश कुमार।' -> 'RAMESH KUMARA।', 'रमेश, कुमार' -> 'RAMESHA, KUMAR'.
const punctuation = [
  ['रमेश कुमार।', 'RAMESH KUMAR'],
  ['रमेश, कुमार', 'RAMESH, KUMAR'],
  ['कुमार॥', 'KUMAR'],
  ['रमेश।कुमार', 'RAMESH KUMAR'],
  ['मकान नंबर 12, गली नंबर 3, शिवाजी नगर।', 'MAKAN NUMBER 12, GALI NUMBER 3, SHIVAJI NAGAR'],
  ['राम-लाल', 'RAM-LAL'],
  ['(सुनीता)', '(SUNITA)'],
  ['मकान नंबर १२/३', 'MAKAN NUMBER 12/3'],
  ['सुरेश yadav, लखनऊ', 'SURESH YADAV, LUCKNOW'],
  ['  रमेश   कुमार  ', 'RAMESH KUMAR'],
  ['', ''],
];

describe('toBlockCapitals: punctuation and spacing', () => {
  for (const [hi, en] of punctuation) it(`${JSON.stringify(hi)} -> ${en}`, () => expect(toBlockCapitals(hi)).toBe(en));
});

const places = [
  ['दिल्ली', 'DELHI'], ['हैदराबाद', 'HYDERABAD'], ['अहमदाबाद', 'AHMEDABAD'], ['मेरठ', 'MEERUT'],
  ['गाज़ियाबाद', 'GHAZIABAD'], ['गुड़गांव', 'GURGAON'], ['बरेली', 'BAREILLY'], ['पंजाब', 'PUNJAB'],
  ['सेक्टर 15, नोएडा', 'SECTOR 15, NOIDA'], ['गाँव रामपुर, तहसील सदर', 'GAON RAMPUR, TEHSIL SADAR'],
  ['फ्लैट 4, ब्लॉक C', 'FLAT 4, BLOCK C'], ['घंटाघर चौक', 'GHANTAGHAR CHOWK'],
];

describe('toBlockCapitals: places and address words (EXCEPTIONS)', () => {
  for (const [hi, en] of places) it(`${hi} -> ${en}`, () => expect(toBlockCapitals(hi)).toBe(en));
});

// 29 Nov: a real test printed part of an address in Devanagari. Every sign in the Devanagari block must now come
// out as Latin capitals, digits or nothing.
describe('no Devanagari left behind', () => {
  it.each([
    ['कॅम', 'KEM'], ['ऍप', 'EP'], ['ॐ प्रकाश', 'OM PRAKASH'], ['घर नंबर ४१४', 'GHAR NUMBER 414'], ['ऋषि', 'RISHI'],
  ])('%s -> %s', (hi, en) => expect(toBlockCapitals(hi)).toBe(en));

  it('leaves no Devanagari letter, sign or digit in any word', () => {
    const block = Array.from({ length: 0x80 }, (_, i) => String.fromCharCode(0x0900 + i));
    const leftovers = [];
    for (const ch of block) {
      for (const word of [ch, `क${ch}`, `${ch}क`, `रा${ch}म`]) {
        const out = toBlockCapitals(word);
        if (/[\u0900-\u097F]/.test(out)) leftovers.push(`${word} -> ${out}`);
      }
    }
    expect(leftovers).toEqual([]);
  });
});

describe('compound names (Re-KYC test, 7 Dec)', () => {
  it.each([['रामप्रसाद वर्मा', 'RAMPRASAD VERMA'], ['शिवप्रसाद', 'SHIVPRASAD'], ['रामकुमार', 'RAMKUMAR']])('%s -> %s', (hi, en) =>
    expect(toBlockCapitals(hi)).toBe(en),
  );
});

describe('Balewa: the spellings Chrome hears (owner test, 13 Dec)', () => {
  it.each(['बलेवा', 'बालवा', 'बलवा', 'बालेवा', 'बलैवा'])('%s -> BALEWA', (word) => {
    expect(toBlockCapitals(word)).toBe('BALEWA');
  });
});
