import { describe, it, expect } from 'vitest';
import { toBoxes, toDateBoxes, printRows } from './layout.js';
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
