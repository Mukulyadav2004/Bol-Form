import { describe, it, expect } from 'vitest';
import { toBoxes, toDateBoxes, printRows, choiceOptions, printable, assertPrintable } from './layout.js';
import { FORMS, getForm } from '../forms/index.js';

const STARTED = new Date(2026, 10, 29, 10, 0).getTime();
const withdrawal = getForm(FORMS, 'withdrawal');
const values = {
  name: { value: 'LAKSHMI NARAYAN SHARMA', display: 'LAKSHMI NARAYAN SHARMA' },
  account: { value: '123456789012', display: '1234 5678 9012' },
  amount: { value: 12500, display: '₹12,500' },
  mobile: { value: '9876543210', display: '98765 43210' },
};

describe('boxes', () => {
  it('puts one character per box, leaves spaces and the rest empty', () => {
    expect(toBoxes('RAM DAS', 9)).toEqual(['R', 'A', 'M', '', 'D', 'A', 'S', '', '']);
    expect(toBoxes('', 3)).toEqual(['', '', '']);
  });

  it('splits a date into DD / MM / YYYY boxes', () => {
    expect(toDateBoxes('29/11/2026')).toEqual([['2', '9'], ['1', '1'], ['2', '0', '2', '6']]);
    expect(toDateBoxes('')).toEqual([['', ''], ['', ''], ['', '', '', '']]);
  });
});

describe('withdrawal slip print layout', () => {
  const rows = printRows(withdrawal, values, STARTED);
  const cell = (id) => rows.flat().find((c) => c.id === id);

  it('prints only BLOCK CAPITALS, digits and the amount signs', () => {
    for (const c of rows.flat()) expect(c.text).toMatch(/^[A-Z0-9 ,/.'-]*$/);
  });

  it('fills the boxes and the ruled line', () => {
    expect(cell('name').style).toBe('boxes');
    expect(cell('name').boxes.slice(0, 8)).toEqual(['L', 'A', 'K', 'S', 'H', 'M', 'I', '']);
    expect(cell('account').boxes.join('')).toBe('123456789012');
    expect(cell('mobile').boxes.join('')).toBe('9876543210');
    expect(cell('amount_words')).toMatchObject({ style: 'line', text: 'RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY' });
    expect(cell('amount')).toMatchObject({ style: 'amount', text: '12,500/-' });
    expect(cell('date')).toMatchObject({ style: 'date', align: 'end', groups: [['2', '9'], ['1', '1'], ['2', '0', '2', '6']] });
  });

  it('prints a name too long for its boxes on a line instead of cutting it off', () => {
    const long = { ...values, name: { value: 'VENKATA SATYANARAYANA MURTHY', display: 'VENKATA SATYANARAYANA MURTHY' } };
    const name = printRows(withdrawal, long, STARTED).flat().find((c) => c.id === 'name');
    expect(name).toMatchObject({ style: 'line', text: 'VENKATA SATYANARAYANA MURTHY' });
  });

  it('leaves a skipped mobile number as empty boxes', () => {
    const skipped = { ...values, mobile: { value: null, display: '', via: 'skip' } };
    const mobile = printRows(withdrawal, skipped, STARTED).flat().find((c) => c.id === 'mobile');
    expect(mobile.boxes).toEqual(Array(10).fill(''));
  });
});

describe('FD form print layout', () => {
  const fd = getForm(FORMS, 'fd');
  const fdValues = {
    name: { value: 'SUNITA DEVI SHARMA', display: 'SUNITA DEVI SHARMA' },
    dob: { value: { day: 15, month: 3, year: 1958 }, display: '15/03/1958' },
    gender: { value: 'female', display: 'FEMALE' },
    mobile: { value: '9876543210', display: '98765 43210' },
    house: { value: '414', display: '414', part: 'HOUSE NO 414' },
    gali: { value: null, display: '', part: '', via: 'skip' },
    village: { value: 'BALEVA', display: 'BALEVA', part: 'VILLAGE BALEVA' },
    district: { value: 'SITAPUR', display: 'SITAPUR', part: 'DISTRICT SITAPUR' },
    pin: { value: '226001', display: '226001' },
    account: { value: '123456789012', display: '1234 5678 9012' },
    amount: { value: 50000, display: '₹50,000' },
    period: { value: 24, display: '24 MONTHS' },
    nominee: { value: 'SITA DEVI', display: 'SITA DEVI' },
    relation: { value: 'daughter', display: 'DAUGHTER' },
  };
  const rows = printRows(fd, fdValues, STARTED);
  const cell = (id) => rows.flat().find((c) => c.id === id);

  it('prints every question of the form, in BLOCK CAPITALS and digits only', () => {
    // Printed directly, or as part of a derived line (the address parts are in the address line).
    const printed = new Set(rows.flat().flatMap((c) => [c.id, ...(fd.fields.find((f) => f.id === c.id).from || [])]));
    for (const field of fd.fields) expect(printed.has(field.id), field.id).toBe(true);
    assertPrintable(rows);
    for (const c of rows.flat()) expect(c.text).toMatch(/^[A-Z0-9 ,/.'-]*$/);
    for (const c of rows.flat().filter((x) => x.options)) for (const o of c.options) expect(o.label).toMatch(/^[A-Z0-9 ]+$/);
  });

  it('ticks the chosen gender, period and relation', () => {
    expect(cell('gender').options).toEqual([
      { label: 'MALE', ticked: false }, { label: 'FEMALE', ticked: true }, { label: 'OTHER', ticked: false },
    ]);
    expect(cell('period').options.map((o) => o.label)).toEqual(['12', '24', '36', '60']);
    expect(cell('period').options.filter((o) => o.ticked)).toEqual([{ label: '24', ticked: true }]);
    expect(cell('relation').options.find((o) => o.ticked).label).toBe('DAUGHTER');
    expect(cell('dob')).toMatchObject({ style: 'date', groups: [['1', '5'], ['0', '3'], ['1', '9', '5', '8']] });
    expect(cell('pin').boxes.join('')).toBe('226001');
    expect(cell('amount_words').text).toBe('RUPEES FIFTY THOUSAND ONLY');
    // The address parts joined with commas; the skipped gali leaves no gap.
    expect(cell('address_line')).toMatchObject({ style: 'line', text: 'HOUSE NO 414, VILLAGE BALEVA, DISTRICT SITAPUR' });
  });

  it('leaves every tick box empty when nothing is chosen, and refuses a choice style on other fields', () => {
    expect(choiceOptions(fd.fields.find((f) => f.id === 'gender'), undefined).every((o) => !o.ticked)).toBe(true);
    expect(() => choiceOptions(fd.fields.find((f) => f.id === 'name'), { value: 'x' })).toThrow(/choice or months/);
  });

  it('prints a relation said in words on the ticked box instead of OTHER', () => {
    const relation = fd.fields.find((f) => f.id === 'relation');
    const options = choiceOptions(relation, { value: 'other', display: 'BHATIJA' });
    expect(options.filter((o) => o.ticked)).toEqual([{ label: 'BHATIJA', ticked: true }]);
    expect(options.map((o) => o.label)).toEqual(['WIFE', 'HUSBAND', 'SON', 'DAUGHTER', 'MOTHER', 'FATHER', 'BROTHER', 'SISTER', 'BHATIJA']);
    expect(choiceOptions(relation, { value: 'other', display: 'OTHER' }).at(-1)).toEqual({ label: 'OTHER', ticked: true });
  });
});

describe('no Devanagari on the printed form, ever', () => {
  it('printable(): spoken numbers -> digits, Devanagari -> capitals, nothing else left', () => {
    expect(printable('मकान नंबर चार सौ चौदह, गाँव बलेवा')).toBe('MAKAN NUMBER 414, GAON BALEVA');
    expect(printable('RAMESH KUMAR')).toBe('RAMESH KUMAR');
    expect(printable('कॅम ॐ ꣲ')).not.toMatch(/[\u0900-\u097F\uA8E0-\uA8FF]/);
  });

  it('even a value that reached the form in Devanagari is printed in capitals', () => {
    const leaked = { ...values, name: { value: 'रमेश कुमार', display: 'रमेश कुमार' } };
    const rows = assertPrintable(printRows(withdrawal, leaked, STARTED));
    expect(rows.flat().find((c) => c.id === 'name').boxes.join('')).toBe('RAMESHKUMAR');
  });

  it('assertPrintable() fails loudly if Devanagari ever gets through', () => {
    expect(() => assertPrintable([[{ id: 'x', text: 'गली' }]])).toThrow(/Devanagari on the printed form in x/);
  });
});
