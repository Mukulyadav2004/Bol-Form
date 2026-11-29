// Demo mode (CLAUDE.md rule 6): scripted answers played through the real flow engine, for judges without a
// microphone and for the video. Nothing here is a shortcut: every answer goes through the same parsing,
// validation, read-back and print as a spoken one.
//
// A step is:
//   'text'                  a spoken answer (what Chrome would hear)
//   { keypad: '1234…' }     digits typed on the on-screen keypad (the account number is never spoken)
//   { say, note }           a spoken answer with a caption for the viewer, shown while the app reacts to it
//
// demo.test.js plays every script through the reducer, so a script can't drift away from the engine.

const note = (hi, en) => ({ hi, en });

export const DEMOS = [
  {
    id: 'withdrawal',
    label_hi: 'पर्ची का डेमो',
    label_en: 'Withdrawal slip demo',
    // PROJECT_CONTEXT §12: one misheard answer corrected, one invalid mobile number rejected with a reason.
    steps: [
      'हिंदी',
      'हाँ जी, आगे बढ़िए',
      'पैसे निकालने वाली पर्ची',
      {
        say: 'रमेश कुमार वर्मा',
        note: note('मान लीजिए Chrome ने "शर्मा" को "वर्मा" सुन लिया…', 'Say Chrome mishears "Sharma" as "Verma"…'),
      },
      {
        say: 'नहीं',
        note: note('…पढ़कर सुनाने से गलती पकड़ी गई। "नहीं" कहा, नाम दोबारा बताया।', '…the read-back catches it: "no", and the name is said again.'),
      },
      'रमेश कुमार शर्मा',
      'हाँ',
      { keypad: '123456789012' },
      'हाँ सही है',
      'साढ़े सात हज़ार',
      'ठीक है',
      {
        say: '98765 4321',
        note: note('एक अंक छूट गया: सिर्फ़ नौ अंक। ऐप वजह बताकर दोबारा पूछता है।', 'One digit is missing: only nine. The app says why and asks again.'),
      },
      '98765 43210',
      'हाँ',
      'प्रिंट करो',
      'नया फ़ॉर्म',
    ],
  },
  {
    id: 'fd',
    label_hi: 'एफ़डी का डेमो',
    label_en: 'FD form demo',
    // The longer form: dates, choices, address, PIN code, a minimum amount, the period and the nominee.
    steps: [
      'हिंदी',
      'हाँ जी',
      'एफडी करनी है',
      'सुनीता देवी शर्मा',
      'हाँ',
      'पंद्रह मार्च उन्नीस सौ अट्ठावन',
      'सही है',
      'महिला',
      'जी हाँ',
      '98765 43210',
      'हाँ',
      'मकान नंबर 12, गली नंबर 3, शिवाजी नगर', // Chrome's hi-IN writes numbers in an address as digits
      'ठीक है',
      'लखनऊ',
      'हाँ',
      'दो दो छह शून्य शून्य एक',
      'हाँ',
      { keypad: '123456789012' },
      'हाँ',
      {
        say: 'पाँच सौ',
        note: note('एफ़डी में कम से कम एक हज़ार रुपये चाहिए। ऐप वजह बताकर दोबारा पूछता है।', 'An FD needs at least ₹1,000: the app says why and asks again.'),
      },
      'पचास हज़ार',
      'हाँ',
      'दो साल',
      'हाँ',
      'सीता देवी',
      'हाँ',
      'मेरी बेटी है',
      'हाँ',
      'प्रिंट करो',
      'नया फ़ॉर्म',
    ],
  },
];

export const getDemo = (id) => DEMOS.find((d) => d.id === id) || null;

/** A step in its long form: { say } or { keypad }, plus an optional note. */
export const stepOf = (step) => (typeof step === 'string' ? { say: step } : step);
