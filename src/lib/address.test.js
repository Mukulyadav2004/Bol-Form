import { describe, it, expect } from 'vitest';
import { extractAddress, formatPart } from './address.js';

/** The printed part of every slot found, plus the slots said to be empty. */
function parts(text, current = 'house') {
  const { slots, none } = extractAddress(text, { current });
  const out = Object.fromEntries(Object.entries(slots).map(([slot, value]) => [slot, formatPart(slot, value).part]));
  for (const slot of none) out[slot] = null;
  return out;
}

describe('extractAddress: the cases from the real test', () => {
  it('the exact sentence: house 414, no gali, village Baleva; fillers never kept', () => {
    const said = 'गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है';
    expect(parts(said)).toEqual({ house: 'HOUSE NO 414', gali: null, village: 'VILLAGE BALEVA' });
    // Chrome usually gives no commas at all: the keywords alone split it.
    expect(parts(said.replace(/,/g, ''))).toEqual({ house: 'HOUSE NO 414', gali: null, village: 'VILLAGE BALEVA' });
  });

  it('"मकान नंबर बारह गली नंबर तीन शिवाजी नगर लखनऊ": number words become digits; the rest is the place', () => {
    expect(parts('मकान नंबर बारह गली नंबर तीन शिवाजी नगर लखनऊ')).toEqual({
      house: 'HOUSE NO 12', gali: 'GALI NO 3', village: 'SHIVAJI NAGAR LUCKNOW',
    });
  });

  it('"गली नहीं है": the gali is explicitly empty', () => {
    expect(parts('गली नहीं है', 'gali')).toEqual({ gali: null });
    expect(parts('नहीं है', 'gali')).toEqual({ gali: null });
    expect(parts('कोई गली नहीं', 'gali')).toEqual({ gali: null });
  });

  it('"हम बलेवा गांव में रहते हैं": the name before the keyword', () => {
    expect(parts('हम बलेवा गांव में रहते हैं')).toEqual({ village: 'VILLAGE BALEVA' });
  });

  it('"house number 22, ward 5, village Rampur": English and Hinglish', () => {
    expect(parts('house number 22, ward 5, village Rampur')).toEqual({
      house: 'HOUSE NO 22', gali: 'WARD NO 5', village: 'VILLAGE RAMPUR',
    });
  });

  it('"गांव का नाम सीतापुर है"', () => {
    expect(parts('गांव का नाम सीतापुर है', 'village')).toEqual({ village: 'VILLAGE SITAPUR' });
  });
});

describe('extractAddress: more ways of saying it', () => {
  it.each([
    // every part in one answer, in any order
    ['हमारा गांव बलेवा है जिला सीतापुर पिन कोड दो दो छह शून्य शून्य एक', 'house',
      { village: 'VILLAGE BALEVA', district: 'DISTRICT SITAPUR', pin: '226001' }],
    ['जिला सीतापुर गांव बलेवा घर नंबर चार सौ चौदह', 'house',
      { house: 'HOUSE NO 414', village: 'VILLAGE BALEVA', district: 'DISTRICT SITAPUR' }],
    ['बलेवा गांव सीतापुर जिला', 'village', { village: 'VILLAGE BALEVA', district: 'DISTRICT SITAPUR' }],
    // no keyword: the answer to the question being asked, fillers removed
    ['चार सौ चौदह', 'house', { house: 'HOUSE NO 414' }],
    ['जी हमारा मकान नंबर 12 ए है', 'house', { house: 'HOUSE NO 12A' }],
    ['बलेवा', 'village', { village: 'BALEVA' }],
    ['हमारा तो सीतापुर है जी', 'district', { district: 'DISTRICT SITAPUR' }],
    ['शिवाजी नगर', 'gali', { gali: 'SHIVAJI NAGAR' }],
    ['मोहल्ला शिवाजी नगर', 'gali', { gali: 'MOHALLA SHIVAJI NAGAR' }],
    ['3', 'gali', { gali: 'GALI NO 3' }],
    // a house number with the village after it, no keyword for either
    ['414 बलेवा गांव', 'house', { house: 'HOUSE NO 414', village: 'VILLAGE BALEVA' }],
    // the town or city keywords
    ['शहर लखनऊ', 'village', { village: 'LUCKNOW' }],
    // नहीं before another part
    ['नहीं, गांव बलेवा है', 'gali', { gali: null, village: 'VILLAGE BALEVA' }],
  ])('%s (asked: %s)', (said, current, expected) => expect(parts(said, current)).toEqual(expected));

  it('"no" and "न" before a number are "number", not a negation', () => {
    expect(parts('house no 7')).toEqual({ house: 'HOUSE NO 7' });
    expect(parts('मकान न 7')).toEqual({ house: 'HOUSE NO 7' });
  });

  it('only fillers: nothing at all', () => {
    expect(parts('हमारा है जी', 'village')).toEqual({});
  });
});

describe('formatPart', () => {
  it('reads every part back in Hindi and English, and prints capitals and digits only', () => {
    expect(formatPart('house', { kind: 'house', number: '414' })).toEqual({
      value: '414', display: '414', part: 'HOUSE NO 414', speech: { hi: 'मकान नंबर 414', en: 'house number 414' },
    });
    expect(formatPart('village', { kind: 'village', words: ['बलेवा'] })).toEqual({
      value: 'BALEVA', display: 'BALEVA', part: 'VILLAGE BALEVA', speech: { hi: 'गाँव बलेवा', en: 'village Baleva' },
    });
    expect(formatPart('gali', { kind: 'ward', number: '5' }).speech).toEqual({ hi: 'वार्ड नंबर 5', en: 'ward number 5' });
    expect(formatPart('district', { kind: 'district', words: ['सीतापुर'] }).part).toBe('DISTRICT SITAPUR');
    expect(formatPart('pin', { kind: 'pin', number: '226001' }).speech.hi).toBe('पिन कोड दो दो छह। शून्य शून्य एक');
  });
});

describe('extractAddress: state and landmark (Re-KYC)', () => {
  it.each([
    ['मकान नंबर 12 राम मंदिर के पास सीतापुर उत्तर प्रदेश', 'house',
      { house: 'HOUSE NO 12', landmark: 'NEAR RAM MANDIR', village: 'SITAPUR', state: 'UTTAR PRADESH' }],
    ['उत्तर प्रदेश', 'state', { state: 'UTTAR PRADESH' }],
    ['यूपी', 'state', { state: 'UTTAR PRADESH' }],
    ['हम बिहार में रहते हैं', 'state', { state: 'BIHAR' }],
    ['राज्य मध्य प्रदेश', 'state', { state: 'MADHYA PRADESH' }],
    ['दिल्ली', 'state', { state: 'DELHI' }],
    ['दिल्ली', 'village', { village: 'DELHI' }], // at the city question Delhi stays the city
    ['स्कूल के सामने', 'landmark', { landmark: 'OPPOSITE SCHOOL' }],
    ['near railway station', 'landmark', { landmark: 'NEAR RAILWAY STATION' }],
    ['पानी की टंकी', 'landmark', { landmark: 'PANI TANKI' }],
    ['गांव बलेवा राम मंदिर के पास', 'village', { village: 'VILLAGE BALEVA', landmark: 'NEAR RAM MANDIR' }],
  ])('%s (asked: %s)', (said, current, expected) => expect(parts(said, current)).toEqual(expected));

  it('reads a landmark back the Hindi way round, and a state by its own name', () => {
    expect(formatPart('landmark', { kind: 'near', words: ['राम', 'मंदिर'] }).speech).toEqual({ hi: 'राम मंदिर के पास', en: 'near Ram Mandir' });
    expect(formatPart('state', { kind: 'state', print: 'UTTAR PRADESH', words: ['उत्तर प्रदेश'] }).speech.hi).toBe('उत्तर प्रदेश');
  });
});
