import { describe, it, expect } from 'vitest';
import { FORMS, getForm, askableFields, displayText, printText, DERIVE_KINDS } from './index.js';
import { validate } from '../lib/validators.js';
import { matchChoice } from '../lib/commands.js';
import { matchCommand } from '../lib/commands.js';

const STARTED = new Date(2026, 10, 29, 10, 0).getTime();
const TEXT_KEYS = ['label_en', 'label_hi'];
const ASK_KEYS = ['question_hi', 'question_en', 'help_hi', 'help_en'];

describe.each(FORMS.map((form) => [form.id, form]))('form %s', (id, form) => {
  it('has unique field ids and the texts every field needs', () => {
    const ids = form.fields.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const field of form.fields) {
      for (const key of TEXT_KEYS) expect(field[key], `${field.id}.${key}`).toBeTruthy();
      if (field.type === 'derived') {
        expect(DERIVE_KINDS).toContain(field.derive);
      } else {
        for (const key of ASK_KEYS) expect(field[key], `${field.id}.${key}`).toBeTruthy();
        expect(typeof field.required, `${field.id}.required`).toBe('boolean');
      }
    }
  });

  it('only uses field types the validators know', () => {
    for (const field of askableFields(form)) expect(() => validate(field, 'x')).not.toThrow();
  });

  it('asks one short sentence per question (TTS rule T6)', () => {
    for (const field of askableFields(form)) {
      for (const key of ASK_KEYS) expect(field[key].length, `${field.id}.${key}`).toBeLessThan(90);
    }
  });

  it('resolves "<label> बदलो" and "change <label>" to the right field', () => {
    const fields = askableFields(form);
    for (const field of fields) {
      expect(matchCommand(`${field.label_hi} बदलो`, { fields })).toEqual({ type: 'change', fieldId: field.id });
      expect(matchCommand(`change ${field.label_en}`, { fields })).toEqual({ type: 'change', fieldId: field.id });
      for (const alias of field.aliases || []) {
        expect(matchCommand(`${alias} बदलो`, { fields }), alias).toEqual({ type: 'change', fieldId: field.id });
      }
    }
  });

  it('has a print layout that only names real fields', () => {
    const ids = new Set(form.fields.map((f) => f.id));
    const pages = form.print.pages || [form.print];
    for (const page of pages) {
      expect(page.title_en).toBe(page.title_en.toUpperCase());
      for (const cell of page.rows.flat()) {
        if (cell.style === 'text' || cell.style === 'ticks') {
          expect(cell.id, JSON.stringify(cell)).toBeTruthy(); // fixed text and ticks name no field
          for (const o of cell.options || []) if (o.tick && o.tick !== true) expect(ids.has(o.tick.field), o.tick.field).toBe(true);
        } else {
          expect(ids.has(cell.field), cell.field).toBe(true);
        }
      }
    }
    for (const field of form.fields) {
      for (const cond of [field.askIf, ...(field.askIf?.all || [])].filter((c) => c?.field)) expect(ids.has(cond.field), cond.field).toBe(true);
    }
  });
});

describe('choosing a form by voice', () => {
  const choices = FORMS.map((f) => ({ id: f.id, ...f.choice }));
  it.each([
    ['पैसे निकालने की पर्ची', 'withdrawal'],
    ['निकासी पर्ची', 'withdrawal'],
    ['पैसे निकालना है', 'withdrawal'],
    ['withdrawal slip', 'withdrawal'],
    ['withdraw', 'withdrawal'],
    ['cash', 'withdrawal'],
    ['पैसे निकालने हैं', 'withdrawal'],
    ['fd करना है', 'fd'],
    ['एफडी पर्ची', 'fd'],
    // Chrome hi-IN often hears "FD" as "HD" (real test, 30 Nov)
    ['HD', 'fd'], ['hd करना है', 'fd'], ['एचडी', 'fd'], ['एच डी', 'fd'], ['h.d.', 'fd'],
    ['एफ डी', 'fd'],
    ['फिक्स्ड डिपॉजिट खोलना है', 'fd'],
    ['फिक्स डिपॉजिट', 'fd'],
    ['पैसे जमा करने हैं', 'fd'],
    ['पहला वाला', 'rekyc'],
    ['दूसरा वाला', 'withdrawal'],
    ['केवाईसी', 'rekyc'],
    ['केवाईसी पर्ची', 'rekyc'],
    ['के वाई सी पर्ची', 'rekyc'],
    ['KYC parchi', 'rekyc'],
    ['के वाईसी पर्ची', 'rekyc'],
    ['केवाई सी पर्ची', 'rekyc'],
    ['के.वाई.सी.', 'rekyc'],
    ['re-kyc', 'rekyc'],
    ['रीकेवाईसी', 'rekyc'],
    ['री केवाईसी फॉर्म भरना है', 'rekyc'],
    ['KYC update', 'rekyc'],
    // Generic nouns alone must never default to withdrawal (or any form)
    ['पर्ची', null],
    ['parchi', null],
    ['पर्ची भरनी है', null],
    ['पर्ची भर दो', null],
    ['फॉर्म भरना है', null],
    ['फॉर्म', null],
    ['form', null],
    ['स्लिप', null],
    ['slip', null],
    ['निकासी या एफडी', null],
  ])('%s -> %s', (said, expected) => {
    expect(matchChoice(said, choices)?.id ?? null).toBe(expected);
  });
});

describe('withdrawal slip values', () => {
  const form = getForm(FORMS, 'withdrawal');
  const field = (id) => form.fields.find((f) => f.id === id);
  const values = {
    name: { value: 'RAMESH KUMAR', display: 'RAMESH KUMAR' },
    account: { value: '123456789012', display: '1234 5678 9012' },
    amount: { value: 12500, display: '₹12,500' },
    mobile: { value: null, display: '' },
  };

  it('asks name, account, amount and mobile, in that order', () => {
    expect(askableFields(form).map((f) => f.id)).toEqual(['name', 'account', 'amount', 'mobile']);
  });

  it('derives the amount in words and today\'s date', () => {
    expect(displayText(field('amount_words'), values, STARTED)).toBe('RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY');
    expect(displayText(field('amount_words'), {}, STARTED)).toBe('');
    expect(displayText(field('date'), values, STARTED)).toBe('29/11/2026');
  });

  it('prints capitals and plain digits, and nothing for a skipped field', () => {
    expect(printText(field('name'), values, STARTED)).toBe('RAMESH KUMAR');
    expect(printText(field('account'), values, STARTED)).toBe('123456789012');
    expect(printText(field('amount'), values, STARTED)).toBe('12,500/-');
    expect(printText(field('mobile'), values, STARTED)).toBe('');
    expect(printText(field('name'), {}, STARTED)).toBe('');
  });
});

describe('FD form values', () => {
  const form = getForm(FORMS, 'fd');
  const field = (id) => form.fields.find((f) => f.id === id);
  const today = new Date(STARTED);

  it('takes a date of birth of someone 18 or older only', () => {
    expect(validate(field('dob'), 'पंद्रह मार्च उन्नीस सौ अट्ठावन', { today })).toMatchObject({ ok: true, display: '15/03/1958' });
    expect(validate(field('dob'), '1 जनवरी 2015', { today })).toMatchObject({ ok: false, error: { code: 'age_too_young', minAge: 18 } });
  });

  it('needs at least ₹1,000 and offers 1, 2, 3 or 5 years', () => {
    expect(validate(field('amount'), 'पाँच सौ')).toMatchObject({ ok: false, error: { code: 'amount_min', min: 1000 } });
    expect(validate(field('amount'), 'पचास हज़ार')).toMatchObject({ ok: true, value: 50000 });
    expect(validate(field('period'), 'दो साल')).toMatchObject({ ok: true, value: 24, display: '24 MONTHS' });
    expect(validate(field('period'), 'चार साल')).toMatchObject({ ok: false, error: { code: 'months_not_allowed' } });
  });

  it('understands gender and nominee relation in any wording', () => {
    expect(validate(field('gender'), 'जी मैं औरत हूँ')).toMatchObject({ ok: true, value: 'female', display: 'FEMALE' });
    expect(validate(field('relation'), 'मेरी पत्नी है')).toMatchObject({ ok: true, value: 'wife' });
    expect(validate(field('relation'), 'बिटिया')).toMatchObject({ ok: true, value: 'daughter' });
    expect(validate(field('relation'), 'मेरा भाई')).toMatchObject({ ok: true, value: 'brother', display: 'BROTHER' });
    expect(validate(field('relation'), 'मेरी माँ हैं')).toMatchObject({ ok: true, value: 'mother' });
    expect(validate(field('relation'), 'पापा')).toMatchObject({ ok: true, value: 'father' });
    expect(validate(field('relation'), 'दीदी')).toMatchObject({ ok: true, value: 'sister' });
  });

  it('keeps any other relation as said, in capitals, but never an unclear answer', () => {
    expect(validate(field('relation'), 'मेरा भतीजा है')).toMatchObject({
      ok: true, value: 'other', display: 'BHATIJA', speech: { hi: 'भतीजा', en: 'Bhatija' },
    });
    expect(validate(field('relation'), 'nephew')).toMatchObject({ ok: true, value: 'other', display: 'NEPHEW' });
    expect(validate(field('relation'), 'अन्य')).toMatchObject({ ok: true, value: 'other', display: 'OTHER' });
    for (const unclear of ['पता नहीं', 'पत्नी या बेटी', 'हाँ', 'है जी', 'मुझे अभी याद नहीं आ रहा है कौन']) {
      expect(validate(field('relation'), unclear), unclear).toMatchObject({ ok: false, error: { code: 'choice_unclear' } });
    }
    // gender has no free answer
    expect(validate(field('gender'), 'भतीजा')).toMatchObject({ ok: false });
  });

  it('tells the PIN code apart from a bank PIN, and keeps the nominee apart from the name', () => {
    expect(field('pin').help_hi).toContain('बैंक का पिन नहीं');
    const fields = askableFields(form);
    expect(matchCommand('नॉमिनी का नाम बदलो', { fields })).toEqual({ type: 'change', fieldId: 'nominee' });
    expect(matchCommand('नाम बदलो', { fields })).toEqual({ type: 'change', fieldId: 'name' });
    expect(matchCommand('मेरा नाम बदलो', { fields })).toEqual({ type: 'change', fieldId: 'name' });
  });
});
