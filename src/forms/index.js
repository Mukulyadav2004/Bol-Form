// The form registry. Each paper form is one JSON file (fields, questions, print layout); adding a form means
// adding a JSON file here, with no engine changes (PROJECT_CONTEXT §7). Pure: no browser APIs.
//
// Field types are the ones validate() knows (name, text, address, mobile, pin, keypad, amount, date, choice,
// months, address_part), plus `derived`: filled in automatically, never asked (amount in words, today's date,
// the address line). A field with "screen": false is printed but not shown in the on-screen preview.
//
// "askIf" makes a field conditional on earlier answers: it is asked, shown and printed only while the
// condition holds. { "field": "changed", "equals": "yes" }, { "field": "x", "in": [..] },
// { "field": "x", "answered": true }, { "all": [..] },
// { "any": [..] }, { "not": {..} }. A field with no askIf is always active, so older forms are unchanged.

import withdrawal from './withdrawal.json';
import fd from './fd.json';
import rekyc from './rekyc.json';
import { amountToWordsEN, formatDate, todayParts } from '../lib/numbers.js';
import { formatIndian } from '../lib/validators.js';

// Re-KYC first: real users found the withdrawal slip easy; Re-KYC is the one seniors struggle with (7 Dec).
export const FORMS = [rekyc, withdrawal, fd];

export const getForm = (forms, id) => forms.find((form) => form.id === id) || null;
export const isAskable = (field) => field.type !== 'derived';

/** Typed on the on-screen keypad, never spoken or read aloud (T15): account number, customer ID, PAN. */
export const usesKeypad = (field) => field?.type === 'keypad' || field?.type === 'pan';

/** Does an askIf condition hold for these answers? Compares the confirmed `value` of the named field. */
export function conditionHolds(cond, values = {}) {
  if (!cond) return true;
  if (Array.isArray(cond.all)) return cond.all.every((c) => conditionHolds(c, values));
  if (Array.isArray(cond.any)) return cond.any.some((c) => conditionHolds(c, values));
  if (cond.not) return !conditionHolds(cond.not, values);
  const value = values[cond.field]?.value;
  if (cond.answered === true) return value !== undefined && value !== null;
  if ('equals' in cond) return value === cond.equals;
  if (Array.isArray(cond.in)) return cond.in.includes(value);
  throw new Error(`askIf: unknown condition ${JSON.stringify(cond)}`);
}

/** Is this field part of the form for these answers (asked, shown, printed)? */
export const isActive = (field, values = {}) => conditionHolds(field.askIf, values);

/** The fields to ask, in order. With `values`, only those whose askIf holds; without, all of them. */
export const askableFields = (form, values) =>
  form ? form.fields.filter((f) => isAskable(f) && (values === undefined || isActive(f, values))) : [];

// Derived fields. `startedAt` is when the session started (ms), so "today" stays fixed while filling.
const DERIVE = {
  amountWords: (field, values) => {
    const amount = values[field.from]?.value;
    return Number.isInteger(amount) ? amountToWordsEN(amount) : '';
  },
  today: (field, values, startedAt) => formatDate(todayParts(new Date(startedAt))),
  // A fixed value printed on the form, such as the country INDIA.
  constant: (field) => String(field.value ?? ''),
  // The address parts joined for the printed form: "HOUSE NO 414, VILLAGE BALEVA, DISTRICT SITAPUR".
  addressLine: (field, values) =>
    field.from
      .map((id) => values[id])
      .filter((entry) => entry && entry.value !== null && entry.value !== undefined)
      .map((entry) => entry.part || entry.display)
      .filter(Boolean)
      .join(', '),
};

export const DERIVE_KINDS = Object.keys(DERIVE);

/** What the screen shows for a field: the confirmed display text or derived value; '' if empty or skipped. */
export function displayText(field, values, startedAt) {
  if (!isActive(field, values)) return '';
  if (field.type === 'derived') return DERIVE[field.derive](field, values, startedAt);
  return values[field.id]?.display ?? '';
}

/** What the printed form shows for a field: BLOCK CAPITALS and digits only (PROJECT_CONTEXT T10). */
export function printText(field, values, startedAt) {
  if (!isActive(field, values)) return ''; // a section skipped by its askIf is left blank
  if (field.type === 'derived') return DERIVE[field.derive](field, values, startedAt);
  const entry = values[field.id];
  if (!entry || entry.value === null || entry.value === undefined) return '';
  switch (field.type) {
    case 'amount':
      return `${formatIndian(entry.value)}/-`;
    case 'mobile':
    case 'pin':
    case 'keypad':
    case 'pan':
      return String(entry.value);
    case 'date':
      return formatDate(entry.value);
    default:
      return String(entry.display).toUpperCase();
  }
}
