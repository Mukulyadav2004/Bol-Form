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
];

export const getDemo = (id) => DEMOS.find((d) => d.id === id) || null;

/** A step in its long form: { say } or { keypad }, plus an optional note. */
export const stepOf = (step) => (typeof step === 'string' ? { say: step } : step);
