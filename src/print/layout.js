// What goes in each box of the printed form. Pure, so the layout rules are unit-tested; PrintedForm.jsx only
// draws what this returns. The layout itself is data in each form's JSON (`print.rows`).
//
// Cell styles:
//   boxes   one character per box, like a real bank form (falls back to a line if the text is too long)
//   date    DD / MM / YYYY in boxes
//   line    text on a ruled line (amount in words)
//   amount  "₹" and the amount in one wide box
//   choice  every option in capitals with a tick box, the chosen one marked X (gender, relation, period)

import { printText } from '../forms/index.js';
import { toBlockCapitals } from '../lib/translit.js';
import { numberWordsToDigits } from '../lib/numbers.js';

// Hard rule (CLAUDE.md 4, PROJECT_CONTEXT T10): no printed value may ever contain Devanagari.
const DEVANAGARI = /[\u0900-\u097F\uA8E0-\uA8FF]/;
const DEVANAGARI_ALL = /[\u0900-\u097F\uA8E0-\uA8FF]/g;

/**
 * Every printed value passes through here: spoken numbers -> digits, Devanagari -> English capitals, upper case.
 * Values are already capitals when confirmed; this is the last line of defence, and anything it can't
 * transliterate is dropped rather than printed.
 */
export function printable(text) {
  let out = String(text ?? '');
  if (DEVANAGARI.test(out)) out = toBlockCapitals(numberWordsToDigits(out));
  return out.toUpperCase().replace(DEVANAGARI_ALL, '').replace(/\s+/g, ' ').trim();
}

/** Throws if any printed cell still holds Devanagari (used by the tests over every form and demo). */
export function assertPrintable(rows) {
  for (const cell of rows.flat()) {
    const texts = [cell.text, ...(cell.boxes || []), ...(cell.groups || []).flat(), ...(cell.options || []).map((o) => o.label)];
    const bad = texts.find((t) => DEVANAGARI.test(String(t)));
    if (bad !== undefined) throw new Error(`Devanagari on the printed form in ${cell.id}: "${bad}"`);
  }
  return rows;
}

/** n boxes, one character each ('' for an empty box). Spaces stay empty boxes, as people leave them. */
export function toBoxes(text, n) {
  const chars = [...String(text ?? '')].slice(0, n).map((c) => (c === ' ' ? '' : c));
  return [...chars, ...Array(Math.max(0, n - chars.length)).fill('')];
}

/** "29/11/2026" -> [['2','9'], ['1','1'], ['2','0','2','6']]; empty boxes when there is no date. */
export function toDateBoxes(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text ?? ''));
  if (!match) return [toBoxes('', 2), toBoxes('', 2), toBoxes('', 4)];
  return match.slice(1).map((part) => [...part]);
}

/**
 * The options of a choice or period field, each { label, ticked }, for tick boxes. `entry` is the confirmed
 * value. A relation said in words ("भतीजा", stored as other) is printed on the ticked box instead of OTHER.
 */
export function choiceOptions(field, entry) {
  const value = entry?.value ?? null;
  if (field.type === 'choice') {
    return field.choices.map((c) => {
      const ticked = value === c.id;
      const said = ticked && c.id === 'other' && entry.display && entry.display !== 'OTHER' ? entry.display : null;
      return { label: printable(said || c.label_en), ticked };
    });
  }
  if (field.type === 'months') return field.allowed.map((m) => ({ label: String(m), ticked: value === m })); // label says "(months)"
  throw new Error(`choice style needs a choice or months field, not "${field.type}" (${field.id})`);
}

/** The rows of cells to print for a form and its confirmed values. */
export function printRows(form, values, startedAt) {
  const fields = Object.fromEntries(form.fields.map((f) => [f.id, f]));
  return form.print.rows.map((row) =>
    row.map((cell) => {
      const field = fields[cell.field];
      const text = printable(printText(field, values, startedAt));
      let style = cell.style || 'boxes';
      if (style === 'boxes' && text.length > cell.boxes) style = 'line'; // never cut a name off
      const out = { id: field.id, label_en: field.label_en, label_hi: field.label_hi, style, text, align: cell.align || 'start' };
      if (style === 'boxes') out.boxes = toBoxes(text, cell.boxes);
      if (style === 'date') out.groups = toDateBoxes(text);
      if (style === 'choice') out.options = choiceOptions(field, values[field.id]);
      return out;
    }),
  );
}
