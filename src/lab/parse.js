// What the app's parsers make of each lab transcript. Pure: imported by lab.js and by parse.test.js.

import { parseAmount, parseDigitString, parseDate, formatDate } from '../lib/numbers.js';
import { classifyYesNo, matchCommand, matchChoice } from '../lib/commands.js';
import { validateName, validateText } from '../lib/validators.js';

const LAB_FIELDS = [
  { id: 'name', label_hi: 'नाम', label_en: 'Name' },
  { id: 'mobile', label_hi: 'मोबाइल नंबर', label_en: 'Mobile number', aliases: ['मोबाइल', 'फ़ोन', 'mobile', 'phone'] },
];

const LAB_FORMS = [
  { id: 'withdrawal', label_hi: 'पैसे निकालने की पर्ची', label_en: 'Withdrawal slip', keywords: ['withdrawal', 'निकालना', 'निकालने', 'पर्ची', 'निकासी', 'slip'] },
  { id: 'fd', label_hi: 'एफ़डी फ़ॉर्म', label_en: 'FD form', keywords: ['fd', 'एफडी', 'एफ डी', 'fixed deposit', 'फिक्स्ड डिपॉजिट', 'जमा'] },
];

const orError = (result) => (result.ok ? result.value : `✗ ${result.error.code}`);

export const PARSERS = {
  name: (text) => orError(validateName(text)),
  address: (text) => orError(validateText(text, { address: true })),
  amount: (text) => parseAmount(text),
  digits: (text) => parseDigitString(text),
  date: (text) => {
    const date = parseDate(text);
    return date ? formatDate(date) : null;
  },
  yesno: (text) => classifyYesNo(text),
  command: (text) => {
    const command = matchCommand(text, { fields: LAB_FIELDS });
    if (!command) return null;
    return command.type === 'change' ? `change:${command.fieldId}` : command.type;
  },
  form: (text) => matchChoice(text, LAB_FORMS)?.id ?? null,
};

/**
 * Parse every alternative of a lab row with its item's parser.
 * ok: '✓' alt 1 gives the expected value, '~' only a later alternative does (decision B would still catch it),
 * '✗' none does, '' when the item has no expected value.
 */
export function parseRow(row, items) {
  const item = items.find((i) => i.id === row.item);
  const parse = PARSERS[item?.kind];
  if (!parse || !row.alts?.length) return { text: '', ok: '' };
  const values = row.alts.map((alt) => parse(alt));
  const text = values[0] == null ? '—' : String(values[0]);
  if (item.expect === undefined) return { text, ok: '' };
  const matches = (value) => String(value) === String(item.expect);
  if (matches(values[0])) return { text, ok: '✓' };
  const later = values.findIndex(matches);
  if (later > 0) return { text: `${text} (alt ${later + 1}: ${values[later]})`, ok: '~' };
  return { text, ok: '✗' };
}
