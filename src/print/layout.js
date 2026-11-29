// What goes in each box of the printed form. Pure, so the layout rules are unit-tested; PrintedForm.jsx only
// draws what this returns. The layout itself is data in each form's JSON (`print.rows`).
//
// Cell styles:
//   boxes   one character per box, like a real bank form (falls back to a line if the text is too long)
//   date    DD / MM / YYYY in boxes
//   line    text on a ruled line (amount in words)
//   amount  "₹" and the amount in one wide box

import { printText } from '../forms/index.js';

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

/** The rows of cells to print for a form and its confirmed values. */
export function printRows(form, values, startedAt) {
  const fields = Object.fromEntries(form.fields.map((f) => [f.id, f]));
  return form.print.rows.map((row) =>
    row.map((cell) => {
      const field = fields[cell.field];
      const text = printText(field, values, startedAt);
      let style = cell.style || 'boxes';
      if (style === 'boxes' && text.length > cell.boxes) style = 'line'; // never cut a name off
      const out = { id: field.id, label_en: field.label_en, label_hi: field.label_hi, style, text, align: cell.align || 'start' };
      if (style === 'boxes') out.boxes = toBoxes(text, cell.boxes);
      if (style === 'date') out.groups = toDateBoxes(text);
      return out;
    }),
  );
}
