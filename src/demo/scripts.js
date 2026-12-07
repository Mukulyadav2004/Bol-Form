// Demo mode (CLAUDE.md rule 6): scripted answers played through the real flow engine, for judges without a
// microphone and for the video. Nothing here is a shortcut: every answer goes through the same parsing,
// validation, read-back and print as a spoken one.
//
// A step is:
//   'text'                  a spoken answer (what Chrome would hear)
//   { keypad: '1234…' }     typed on the on-screen keypad (account number, customer ID, PAN: never spoken)
//   { say, note }           a spoken answer with a caption for the viewer, shown while the app reacts to it
//
// demo.test.js plays every script through the reducer, so a script can't drift away from the engine.

const note = (hi, en) => ({ hi, en });

export const DEMOS = [
  {
    id: 'rekyc',
    label_hi: 'री-केवाईसी का डेमो',
    label_en: 'Re-KYC demo',
    // The main form: keypad for the customer ID and PAN, the ID document by name only, an income said as an
    // amount, and "पता नहीं बदला" skipping the whole address section.
    steps: [
      'हिंदी',
      'हाँ जी',
      'री केवाईसी फॉर्म भरना है',
      { keypad: '123456789' },
      'हाँ',
      'रामप्रसाद वर्मा',
      'हाँ',
      'शिवप्रसाद वर्मा',
      'हाँ',
      'बेटा',
      'हाँ',
      'पंद्रह मार्च उन्नीस सौ अट्ठावन',
      'सही है',
      'पुरुष',
      'हाँ',
      'हाँ है',
      { keypad: 'ABCDE1234F' },
      'हाँ',
      {
        say: 'आधार कार्ड',
        note: note('सिर्फ़ कागज़ का नाम पूछा जाता है, उसका नंबर कभी नहीं।', 'Only the name of the document is asked, never its number.'),
      },
      'हाँ',
      'रिटायर हूँ जी',
      'हाँ',
      'पेंशन आती है',
      'हाँ',
      {
        say: 'साल में चालीस हज़ार',
        note: note('रकम बोली, और सही खाने में निशान लगा: <50,000।', 'An amount is said, and the right box is ticked: <50,000.'),
      },
      'हाँ',
      'पुश्तैनी मकान है',
      'हाँ',
      {
        say: 'नहीं जी, वही है',
        note: note('पता नहीं बदला: "There is no change" पर निशान, और पूरा पता नहीं पूछा गया।', 'Nothing changed: "There is no change" is ticked and the whole address section is skipped.'),
      },
      'सीतापुर',
      'हाँ',
      {
        say: 'प्रिंट करो',
        note: note('दोनों पन्ने तैयार: री-केवाईसी और सीकेवाईसी सहमति। प्रिंट बटन दबाइए।', 'Both pages are ready: Re-KYC and the CKYC consent. Press Print.'),
      },
    ],
  },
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
      { say: 'प्रिंट करो', note: note('डेमो में प्रिंट अपने-आप नहीं खुलता: भरा हुआ फ़ॉर्म स्क्रीन पर है, प्रिंट बटन दबाइए।', 'In a demo the print dialog does not open by itself: the filled form is on screen, press Print.') },
    ],
  },
  {
    id: 'fd',
    label_hi: 'एफ़डी का डेमो',
    label_en: 'FD form demo',
    // The longer form: dates, choices, a rambling address split into parts, PIN code, a minimum amount, the
    // period and the nominee.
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
      {
        // Said word for word in a real elderly-style test (29 Nov).
        say: 'गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है',
        note: note(
          'एक लंबे जवाब में मकान नंबर, गाँव और "गली नहीं"। ऐप हर हिस्सा अलग भरता है, बाकी शब्द छोड़ देता है।',
          'One long answer with the house number, the village and "no gali": each part is filled, the rest dropped.',
        ),
      },
      'ठीक है',
      'सीतापुर',
      'हाँ',
      'दो छह एक शून्य शून्य एक',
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
      { say: 'प्रिंट करो', note: note('डेमो में प्रिंट अपने-आप नहीं खुलता: भरा हुआ फ़ॉर्म स्क्रीन पर है, प्रिंट बटन दबाइए।', 'In a demo the print dialog does not open by itself: the filled form is on screen, press Print.') },
    ],
  },
];

export const getDemo = (id) => DEMOS.find((d) => d.id === id) || null;

/** A step in its long form: { say } or { keypad }, plus an optional note. */
export const stepOf = (step) => (typeof step === 'string' ? { say: step } : step);
