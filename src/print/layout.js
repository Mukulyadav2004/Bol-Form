// What goes in each box of the printed form. Pure, so the layout rules are unit-tested; PrintedForm.jsx only
// draws what this returns. The layout itself is data in each form's JSON: `print.rows` for one page, or
// `print.pages` ([{ title_en, title_hi, rows, … }]) for several (Re-KYC + CKYC consent).
//
// Cell styles:
//   boxes   one character per box, like a real bank form; a space is an empty box ("leave space between two
//           words"). With "rows": N, a long value wraps onto N rows of boxes at word breaks.
//   date    DD / MM / YYYY in boxes
//   line    text on a ruled line (amount in words)
//   amount  "₹" and the amount in one wide box
//   choice  every option of a choice field in capitals with a tick box, the chosen one marked X
//   ticks   fixed tick boxes, each ticked when its condition on the answers holds (Account type: Normal;
//           There is no change…; Form 60)
//   text    fixed wording of the form (the consent text), no field
//
// Overflow rule: a value is never cut. If it doesn't fit its boxes (all rows), it is printed in full on a
// ruled line instead, and listed in `overflow` so the review screen tells staff to check it.

import { printText, conditionHolds } from '../forms/index.js';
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
    const texts = [
      cell.text, ...(cell.boxes || []), ...(cell.boxRows || []).flat(), ...(cell.groups || []).flat(), ...(cell.options || []).map((o) => o.label),
    ];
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
      const ticked = Array.isArray(value) ? value.includes(c.id) : value === c.id; // several for a multiple choice
      const said = ticked && c.id === 'other' && entry.display && entry.display !== 'OTHER' ? entry.display : null;
      return { label: printable(said || c.label_en), ticked };
    });
  }
  if (field.type === 'months') return field.allowed.map((m) => ({ label: String(m), ticked: value === m })); // label says "(months)"
  if (field.type === 'band') return field.bands.map((b) => ({ label: printable(b.label_en), ticked: value === b.id }));
  throw new Error(`choice style needs a choice, band or months field, not "${field.type}" (${field.id})`);
}

/**
 * Split a value into at most `rows` lines of at most `n` characters, breaking only between words, so no word is
 * cut across two rows of boxes. null if it doesn't fit (the overflow rule then applies).
 */
export function wrapToBoxes(text, n, rows = 1) {
  const value = String(text ?? '');
  if (value.length <= n) return [value];
  if (rows <= 1) return null;
  const lines = [];
  let line = '';
  for (const word of value.split(' ')) {
    if (word.length > n) return null;
    const next = line ? `${line} ${word}` : word;
    if (next.length <= n) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines.length <= rows ? lines : null;
}

/** A fixed tick box is ticked when its condition holds: true, a condition on the answers, or never (absent). */
const ticked = (tick, values) => (tick === true ? true : tick ? conditionHolds(tick, values) : false);

function printCell(cell, fields, values, startedAt, overflow) {
  const align = cell.align || 'start';
  if (cell.style === 'text') {
    // The form's own English wording, as written (not forced into capitals); never Devanagari (assertPrintable).
    return { id: cell.id, style: 'text', text: String(cell.text_en ?? ''), text_hi: cell.text_hi || '', size: cell.size || 'normal', align };
  }
  if (cell.style === 'ticks') {
    const options = cell.options.map((o) => ({ label: printable(o.label), ticked: ticked(o.tick, values) }));
    return { id: cell.id, label_en: cell.label_en || '', label_hi: cell.label_hi || '', style: 'choice', text: '', options, align };
  }
  const field = fields[cell.field];
  const text = printable(printText(field, values, startedAt));
  let style = cell.style || 'boxes';
  const out = { id: field.id, label_en: cell.label_en || field.label_en, label_hi: cell.label_hi || field.label_hi, style, text, align };
  if (style === 'boxes') {
    const lines = wrapToBoxes(text, cell.boxes, cell.rows || 1);
    if (lines) {
      out.boxRows = Array.from({ length: cell.rows || 1 }, (_, i) => toBoxes(lines[i] || '', cell.boxes));
      out.boxes = out.boxRows[0];
    } else {
      // Never cut a value off: print it whole on a line, and tell staff (review screen).
      out.style = 'line';
      if (!overflow.some((o) => o.id === field.id)) {
        overflow.push({ id: field.id, label_en: out.label_en, label_hi: out.label_hi, text, boxes: cell.boxes * (cell.rows || 1) });
      }
    }
  }
  if (style === 'date') out.groups = toDateBoxes(text);
  if (style === 'choice') out.options = choiceOptions(field, values[field.id]);
  return out;
}

/**
 * Every page of the printed form: [{ title_en, title_hi, …page settings, rows }], plus `overflow`: the values
 * printed on a line because they didn't fit their boxes, for staff to check.
 */
export function printPages(form, values, startedAt) {
  const fields = Object.fromEntries(form.fields.map((f) => [f.id, f]));
  const overflow = [];
  const pages = (form.print.pages || [form.print]).map((page) => ({
    ...page,
    rows: page.rows.map((row) => row.map((cell) => printCell(cell, fields, values, startedAt, overflow))),
  }));
  return { pages, overflow };
}

/** The rows of cells to print for a form and its confirmed values, all pages in order. */
export function printRows(form, values, startedAt) {
  return printPages(form, values, startedAt).pages.flatMap((page) => page.rows);
}
