// Read-back check for user research (?trap=fieldA,fieldB): for the listed fields only, the read-back says a
// deliberately wrong value once, to see whether the person notices. Pure: makes the wrong value; the flow
// engine decides when to use it and logs the answer. Off unless asked for, never in demo mode, and the real
// value is always what gets stored and printed.

import { titleCase } from './text.js';
import { digitsToSpeech, amountToSpeech, dateToSpeech, formatDate } from './numbers.js';

// A, E, I, O, U swapped for a near one, so the name still sounds like a name: RAMESH -> REMESH.
const VOWEL_SWAP = { A: 'E', E: 'A', I: 'E', O: 'U', U: 'O' };

/** One letter changed, from the second letter on: "RAMESH KUMAR" -> "REMESH KUMAR". */
export function changeOneLetter(caps) {
  const chars = [...caps];
  for (let i = 1; i < chars.length; i++) {
    if (VOWEL_SWAP[chars[i]]) {
      chars[i] = VOWEL_SWAP[chars[i]];
      return chars.join('');
    }
  }
  const i = chars.findIndex((c, j) => j > 0 && /[A-Z]/.test(c));
  if (i < 0) return null;
  chars[i] = chars[i] === 'S' ? 'T' : 'S';
  return chars.join('');
}

/** One digit changed in the middle: "9876543210" -> "9876643210". */
export function changeOneDigit(digits) {
  const s = String(digits);
  if (!/\d/.test(s)) return null;
  const positions = [...s].map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
  const at = positions[Math.floor(positions.length / 2)];
  return s.slice(0, at) + String((Number(s[at]) + 1) % 10) + s.slice(at + 1);
}

const fromOption = (o) => ({ value: o.id, display: o.label_en.toUpperCase(), speech: { hi: o.label_hi, en: o.label_en } });

/**
 * A plausible wrong version of a confirmed answer `result` ({ value, display, speech }), or null when the
 * field's type has no sensible wrong value (yes/no, addresses with several parts).
 */
export function perturb(field, result) {
  switch (field.type) {
    case 'choice': {
      if (Array.isArray(result.value)) return null; // several ticks: no single plausible wrong one
      const i = field.choices.findIndex((c) => c.id === result.value);
      return i < 0 ? null : fromOption(field.choices[(i + 1) % field.choices.length]);
    }
    case 'band': {
      // One band off: the next one up, or the one below for the top band.
      const i = field.bands.findIndex((b) => b.id === result.value);
      if (i < 0) return null;
      return fromOption(field.bands[i + 1 < field.bands.length ? i + 1 : i - 1]);
    }
    case 'months': {
      const i = field.allowed.indexOf(result.value);
      if (i < 0) return null;
      const m = field.allowed[(i + 1) % field.allowed.length];
      return { value: m, display: `${m} MONTHS`, speech: { hi: `${m} महीने`, en: `${m} months` } };
    }
    case 'name':
    case 'text': {
      const wrong = changeOneLetter(String(result.value));
      return wrong ? { value: wrong, display: wrong, speech: { hi: titleCase(wrong), en: titleCase(wrong) } } : null;
    }
    case 'mobile':
    case 'pin': {
      const wrong = changeOneDigit(result.value);
      const display = field.type === 'mobile' ? wrong.replace(/^(\d{5})(\d{5})$/, '$1 $2') : wrong;
      return { value: wrong, display, speech: { hi: digitsToSpeech(wrong, 'hi'), en: digitsToSpeech(wrong, 'en') } };
    }
    case 'keypad':
    case 'pan': {
      const wrong = changeOneDigit(result.value);
      if (!wrong) return null;
      return { value: wrong, display: field.type === 'pan' ? `${wrong.slice(0, 5)} ${wrong.slice(5, 9)} ${wrong.slice(9)}` : wrong.replace(/(\d{4})(?=\d)/g, '$1 '), speech: null };
    }
    case 'amount': {
      const wrong = result.value + (result.value >= 10000 ? 1000 : 100);
      return { value: wrong, display: `₹${wrong}`, speech: { hi: amountToSpeech(wrong, 'hi'), en: amountToSpeech(wrong, 'en') } };
    }
    case 'date': {
      const { day, month, year } = result.value;
      const wrong = { day: day < 28 ? day + 1 : day - 1, month, year };
      return { value: wrong, display: formatDate(wrong), speech: { hi: dateToSpeech(wrong, 'hi'), en: dateToSpeech(wrong, 'en') } };
    }
    default:
      return null;
  }
}

/** "?trap=income,name" -> ['income', 'name']. */
export function parseTrapParam(search) {
  const raw = new URLSearchParams(search || '').get('trap');
  return raw ? raw.split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z0-9_-]+$/.test(s)) : [];
}
