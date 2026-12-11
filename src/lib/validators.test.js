import { describe, it, expect } from 'vitest';
import {
  formatIndian, validateName, validateText, validateMobile, validatePin, validateAccount, validateAmount,
  validateDate, validateChoice, validateMonths, validate, pickValid, explainError,
} from './validators.js';

const today = new Date(2026, 10, 29, 12, 0); // 29 Nov 2026, midday

describe('formatIndian', () => {
  it('groups the Indian way', () => {
    expect(formatIndian(5000)).toBe('5,000');
    expect(formatIndian(150000)).toBe('1,50,000');
    expect(formatIndian(12345678)).toBe('1,23,45,678');
    expect(formatIndian(999)).toBe('999');
  });
});

describe('validateName', () => {
  it('transliterates and reads back the Hindi it heard', () => {
    expect(validateName('रमेश कुमार')).toEqual({
      ok: true, value: 'RAMESH KUMAR', display: 'RAMESH KUMAR', speech: { hi: 'रमेश कुमार', en: 'Ramesh Kumar' },
    });
  });
  it('strips filler phrases', () => {
    expect(validateName('मेरा नाम लक्ष्मी नारायण शर्मा है').value).toBe('LAKSHMI NARAYAN SHARMA');
    expect(validateName('जी मेरा नाम सुनीता देवी है जी').value).toBe('SUNITA DEVI');
    expect(validateName('my name is Suresh Yadav').value).toBe('SURESH YADAV');
  });
  it('drops punctuation from names', () => expect(validateName('रमेश, कुमार।').value).toBe('RAMESH KUMAR'));
  it('passes Latin through (typed or en-IN)', () => {
    const r = validateName('ramesh kumar');
    expect(r.value).toBe('RAMESH KUMAR');
    expect(r.speech.hi).toBe('Ramesh Kumar');
  });
  it('rejects digits, too short and too long', () => {
    expect(validateName('रमेश 12').error.code).toBe('name_digits');
    expect(validateName('अ').error.code).toBe('name_short');
    expect(validateName('A'.repeat(61)).error.code).toBe('name_long');
  });
  it('rejects an answer cut off after the filler (day-1 test B2)', () => {
    expect(validateName('मेरा नाम').error.code).toBe('name_short');
    expect(validateName('मेरा नाम है जी').error.code).toBe('name_short');
    expect(validateText('मेरा पता है', { address: true }).error.code).toBe('text_short');
  });
});

describe('validateText', () => {
  it('keeps commas in addresses and strips "मेरा पता है"', () => {
    expect(validateText('मेरा पता है मकान नंबर 12, गली नंबर 3, शिवाजी नगर', { address: true }).value)
      .toBe('MAKAN NUMBER 12, GALI NUMBER 3, SHIVAJI NAGAR');
  });
  it('city', () => expect(validateText('लखनऊ').value).toBe('LUCKNOW'));
  it('rejects one letter', () => expect(validateText('अ').error.code).toBe('text_short'));
});

describe('validateMobile', () => {
  it('accepts ten digits starting 6–9, read back digit by digit', () => {
    expect(validateMobile('नौ आठ सात छह पाँच चार तीन दो एक शून्य')).toEqual({
      ok: true,
      value: '9876543210',
      display: '98765 43210',
      speech: {
        hi: 'नौ आठ सात छह पाँच। चार तीन दो एक शून्य',
        en: 'nine eight seven six five. four three two one zero',
      },
    });
  });
  it('drops +91 and a leading 0', () => {
    expect(validateMobile('+91 98765 43210').value).toBe('9876543210');
    expect(validateMobile('09876543210').value).toBe('9876543210');
  });
  it('explains a wrong length with the count heard', () => {
    expect(validateMobile('98765 4321').error).toEqual({ code: 'mobile_length', got: 9 });
  });
  it('rejects a wrong first digit and no number', () => {
    expect(validateMobile('5876543210').error.code).toBe('mobile_start');
    expect(validateMobile('पता नहीं').error.code).toBe('no_number');
  });
});

describe('validatePin', () => {
  it('accepts six digits', () => expect(validatePin('दो दो छह शून्य शून्य एक').value).toBe('226001'));
  it('rejects wrong length and a leading zero', () => {
    expect(validatePin('22600').error).toEqual({ code: 'pin_length', got: 5 });
    expect(validatePin('022600').error.code).toBe('pin_start');
  });
});

describe('validateAccount (keypad)', () => {
  it('groups digits and is never read aloud', () => {
    expect(validateAccount('123456789012')).toEqual({ ok: true, value: '123456789012', display: '1234 5678 9012', speech: null });
  });
  it('needs 9–18 digits', () => {
    expect(validateAccount('12345678').error.code).toBe('account_length');
    expect(validateAccount('1'.repeat(19)).error.code).toBe('account_length');
  });
});

describe('validateAmount', () => {
  it('a range is not an amount: one amount is asked for', () => {
    expect(validateAmount('दो से तीन हज़ार')).toMatchObject({ ok: false, error: { code: 'amount_range' } });
    expect(validateAmount('पाँच-छह हज़ार')).toMatchObject({ ok: false, error: { code: 'amount_range' } });
    expect(validateAmount('दो हज़ार पाँच सौ')).toMatchObject({ ok: true, value: 2500 });
    expect(validateMonths('दो-तीन साल')).toMatchObject({ ok: false, error: { code: 'months_unclear' } });
  });

  it('parses, formats and reads back in words', () => {
    expect(validateAmount('डेढ़ लाख')).toEqual({
      ok: true, value: 150000, display: '₹1,50,000', speech: { hi: 'एक लाख पचास हज़ार रुपये', en: 'one lakh fifty thousand rupees' },
    });
  });
  it('enforces min and max', () => {
    expect(validateAmount('पाँच सौ', { min: 1000 }).error).toEqual({ code: 'amount_min', min: 1000 });
    expect(validateAmount('एक करोड़').error).toEqual({ code: 'amount_max', max: 9999999 });
  });
  it('rejects fractions and no number', () => {
    expect(validateAmount('ढाई').error.code).toBe('amount_fraction');
    expect(validateAmount('पता नहीं').error.code).toBe('no_number');
  });
});

describe('validateDate (DOB)', () => {
  const dob = { today, minAge: 18, maxAge: 110 };
  it('accepts a valid date of birth', () => {
    const r = validateDate('पंद्रह मार्च उन्नीस सौ अट्ठावन', dob);
    expect(r.value).toEqual({ day: 15, month: 3, year: 1958 });
    expect(r.display).toBe('15/03/1958');
    expect(r.speech.hi).toBe('पंद्रह मार्च उन्नीस सौ अट्ठावन');
  });
  it('checks the age range', () => {
    expect(validateDate('30 नवंबर 2008', dob).error).toEqual({ code: 'age_too_young', minAge: 18 });
    expect(validateDate('29 नवंबर 2008', dob).ok).toBe(true);
    expect(validateDate('1 जनवरी 1900', dob).error.code).toBe('age_too_old');
  });
  it('rejects future and unclear dates', () => {
    expect(validateDate('1 दिसंबर 2026', { today }).error.code).toBe('date_future');
    expect(validateDate('29 नवंबर 2026', { today }).ok).toBe(true);
    expect(validateDate('कल', dob).error.code).toBe('date_unclear');
  });
});

const GENDER = [
  { id: 'male', label_hi: 'पुरुष', label_en: 'Male', keywords: ['आदमी', 'मर्द', 'मेल'] },
  { id: 'female', label_hi: 'महिला', label_en: 'Female', keywords: ['औरत', 'स्त्री', 'फीमेल'] },
  { id: 'other', label_hi: 'अन्य', label_en: 'Other', keywords: ['दूसरा'] },
];

describe('choices', () => {
  // Matching itself is commands.js matchChoice (tested in commands.test.js).
  it('validateChoice gives the option, or explains the options', () => {
    expect(validateChoice('जी मैं औरत हूँ', GENDER)).toMatchObject({ ok: true, value: 'female', display: 'FEMALE' });
    expect(validateChoice('पुरुष या महिला', GENDER)).toMatchObject({ ok: false, error: { code: 'choice_unclear' } });
    expect(explainError(validateChoice('हम्म', GENDER).error)).toBe('कृपया बोलिए: पुरुष, महिला या अन्य।');
  });
});

describe('validateMonths (FD period)', () => {
  const cases = [['दो साल', 24], ['24 महीने', 24], ['36', 36], ['5', 60], ['5 years', 60], ['एक साल के लिए', 12], ['तीन साल', 36]];
  for (const [text, months] of cases) it(`${text} -> ${months}`, () => expect(validateMonths(text).value).toBe(months));
  it('rejects periods that are not offered', () => {
    expect(validateMonths('सात साल').error.code).toBe('months_not_allowed');
    expect(validateMonths('पता नहीं').error.code).toBe('months_unclear');
  });
});

describe('validate (dispatch) and pickValid', () => {
  const mobile = { id: 'mobile', type: 'mobile' };
  it('dispatches by field type', () => {
    expect(validate(mobile, '9876543210').ok).toBe(true);
    expect(validate({ type: 'amount', min: 1000 }, 'पाँच सौ').error.code).toBe('amount_min');
    expect(validate({ type: 'date', minAge: 18 }, '15 मार्च 1958', { today }).ok).toBe(true);
    expect(validate(mobile, '   ').error.code).toBe('empty');
    expect(() => validate({ type: 'nope' }, 'x')).toThrow(/unknown field type/);
  });
  it('uses the first alternative that validates (decision B)', () => {
    const r = pickValid(mobile, ['98765 4321', '98765 43210', '9876543211']);
    expect(r).toMatchObject({ ok: true, value: '9876543210', index: 1, text: '98765 43210' });
  });
  it("reports the first alternative's error when none validates", () => {
    expect(pickValid(mobile, ['98765 4321', '123'])).toMatchObject({ ok: false, error: { code: 'mobile_length', got: 9 }, index: 0 });
    expect(pickValid(mobile, []).error.code).toBe('empty');
  });
});

describe('explainError', () => {
  it('matches the PROJECT_CONTEXT §6 example, with numbers as words', () => {
    expect(explainError({ code: 'mobile_length', got: 9 })).toBe('मोबाइल नंबर में दस अंक होने चाहिए, आपने नौ बोले।');
    expect(explainError({ code: 'mobile_length', got: 9 }, 'en')).toBe('A mobile number has ten digits, I heard nine.');
  });
  it('speaks amounts in words', () => {
    expect(explainError({ code: 'amount_min', min: 1000 })).toBe('कम से कम एक हज़ार रुपये होने चाहिए।');
  });
  it('has a message for every code the validators produce, in both languages', () => {
    const codes = ['empty', 'no_number', 'mobile_start', 'pin_start', 'account_length', 'amount_fraction', 'date_unclear',
      'date_future', 'age_too_old', 'name_short', 'name_long', 'name_digits', 'text_short', 'text_long'];
    for (const code of codes) {
      for (const lang of ['hi', 'en']) expect(explainError({ code }, lang), `${code}/${lang}`).toMatch(/\S/);
    }
  });
});

describe('validateName after the shared cleanup', () => {
  it('number words are not a name', () => {
    for (const text of ['एक दो तीन', 'पंद्रह मार्च उन्नीस सौ अट्ठावन', 'दो हज़ार रुपये']) expect(validateName(text).error.code, text).toBe('name_digits');
  });
  it("someone else's name takes the relative's carrier phrase", () => {
    expect(validateName('पिताजी का नाम है प्यारेलाल यादव', { someoneElse: true }).value).toBe('PYARELAL YADAV');
    expect(validateName('रमेश कुमार, पिता का नाम मोहन लाल').value).toBe('RAMESH KUMAR');
  });
});
