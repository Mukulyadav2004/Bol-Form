import { describe, it, expect } from 'vitest';
import { scrubSensitive, withoutScrubbed, scrubDeep } from './privacy.js';

const scrub = (t) => scrubSensitive(t).text;

describe('scrubSensitive: a PAN, OTP, ATM PIN, account number, customer ID or Aadhaar number is never kept', () => {
  it('replaces a number named just before it', () => {
    expect(scrub('नंबर बदल गया है और ओटीपी आया है 482910')).toBe('नंबर बदल गया है और ओटीपी आया है •••');
    expect(scrub('मनरेगा कार्ड है और कस्टमर आईडी 88451290 है')).toBe('मनरेगा कार्ड है और कस्टमर आईडी ••• है');
    expect(scrub('मेरा एटीएम पिन है 4592 और मोबाइल 94150 22311')).toBe('मेरा एटीएम पिन है ••• और मोबाइल 94150 22311');
    expect(scrub('वोटर आईडी है और पिन नंबर 1234 है')).toBe('वोटर आईडी है और पिन नंबर ••• है');
    expect(scrub('आधार 1234 5678 9012')).toBe('आधार •••');
    expect(scrub('मेरा आधार नंबर एक दो तीन चार पाँच छह सात आठ नौ एक दो तीन है')).toBe('मेरा आधार नंबर ••• है');
    expect(scrub('my otp is 5521')).toBe('my otp is •••');
  });

  it('replaces a PAN anywhere, and any 11 to 18 digit number', () => {
    expect(scrub('हाँ सही है और मेरा पैन नंबर CKPPM4412K है')).toBe('हाँ सही है और मेरा पैन नंबर ••• है');
    expect(scrub('12 मई 1954 है जी और DFGPS9012M')).toBe('12 मई 1954 है जी और •••');
    expect(scrub('कुछ नहीं बदला बस 55001234987 है')).toBe('कुछ नहीं बदला बस ••• है');
  });

  it('keeps what the form asks for: a mobile (also with 0 or +91), a postal PIN code, a date, a house number', () => {
    for (const text of ['9876543210', '+91 98765 43210', '09876543210', 'नौ आठ सात छह पांच चार तीन दो एक शून्य', 'बिहार पिन 841001',
      'पिन कोड 8410', '226001', '15 मार्च 1958', 'मकान नंबर 1234', 'दो हज़ार रुपये', 'आधार कार्ड है']) {
      expect(scrubSensitive(text), text).toEqual({ text, found: false });
    }
    expect(scrub('226001 और मेरा एटीएम पिन 8821 है')).toBe('226001 और मेरा एटीएम पिन ••• है');
  });

  it('what is understood leaves the number out; logs are scrubbed all the way down', () => {
    expect(withoutScrubbed('हाँ सही है और मेरा पैन नंबर ••• है')).toBe('हाँ सही है और मेरा पैन नंबर है');
    expect(scrubDeep({ interim: ['ओटीपी 512098'], n: 3 })).toEqual({ interim: ['ओटीपी •••'], n: 3 });
  });
});
