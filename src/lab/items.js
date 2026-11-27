// The day-1 test script (docs/TEST_NOTES.md). IDs match the notes so results can be compared.
// `core: true` marks the short set every extra speaker records (Step 5).
// `expectsError: true` items still advance to the next item when they end with an error.

export const TTS_ITEMS = [
  { id: 'T1', text: 'आपने कहा: रमेश कुमार। सही है?', check: 'Natural Hindi? Short pause at the colon?' },
  { id: 'T2', text: '9876543210', check: 'One big number, or digit by digit?' },
  { id: 'T3a', text: '1958', check: '"उन्नीस सौ अट्ठावन" or "एक हज़ार नौ सौ…"?' },
  { id: 'T3b', text: '150000', check: '"एक लाख पचास हज़ार", "डेढ़ लाख", or western style?' },
  { id: 'T4', text: 'RAMESH KUMAR', check: 'Understandable in the Hindi voice?' },
  { id: 'T5', text: 'नौ, आठ, सात, छह, पाँच, चार, तीन, दो, एक, शून्य।', check: 'Clear pause between digits?' },
];

export const REC_ITEMS = [
  // Names
  { id: 'N1', group: 'Names', say: 'रमेश कुमार', core: true },
  { id: 'N2', group: 'Names', say: 'सुनीता देवी' },
  { id: 'N3', group: 'Names', say: 'मोहम्मद इरफ़ान' },
  { id: 'N4', group: 'Names', say: 'गुरप्रीत कौर' },
  { id: 'N5', group: 'Names', say: 'अपना पूरा नाम', note: 'Your own full name. Write the correct spelling in Notes.', core: true },
  { id: 'N6', group: 'Names', say: 'मेरा नाम लक्ष्मी नारायण शर्मा है' },
  // Amounts
  { id: 'A1', group: 'Amounts', say: 'पाँच हज़ार', core: true },
  { id: 'A2', group: 'Amounts', say: 'बारह हज़ार पाँच सौ' },
  { id: 'A3', group: 'Amounts', say: 'एक लाख पचास हज़ार', core: true },
  { id: 'A4', group: 'Amounts', say: 'डेढ़ लाख', core: true },
  { id: 'A5', group: 'Amounts', say: 'साढ़े तीन हज़ार रुपये' },
  { id: 'A6', group: 'Amounts', say: 'five thousand rupees', note: 'In English.' },
  // Digits
  { id: 'M1', group: 'Digits', say: 'नौ आठ सात छह पाँच चार तीन दो एक शून्य', core: true },
  { id: 'M2', group: 'Digits', say: 'अट्ठानवे छिहत्तर चौवन बत्तीस दस', note: 'In pairs: 98 76 54 32 10.', core: true },
  { id: 'M3', group: 'Digits', say: 'नौ आठ डबल सात छह पाँच चार तीन दो एक' },
  { id: 'M4', group: 'Digits', say: 'nine eight seven six five four three two one zero', note: 'In English.' },
  { id: 'P1', group: 'Digits', say: 'दो दो छह शून्य शून्य एक', note: 'A PIN code: 226001.' },
  // Dates
  { id: 'D1', group: 'Dates', say: 'पंद्रह मार्च उन्नीस सौ अट्ठावन', core: true },
  { id: 'D2', group: 'Dates', say: 'fifteen March nineteen fifty-eight', note: 'In English.' },
  { id: 'D3', group: 'Dates', say: 'दो अगस्त साठ', note: 'Two-digit year (1960).' },
  // Yes / no
  { id: 'Y1', group: 'Yes / no', say: 'हाँ' },
  { id: 'Y2', group: 'Yes / no', say: 'हाँ जी' },
  { id: 'Y3', group: 'Yes / no', say: 'जी नहीं', core: true },
  { id: 'Y4', group: 'Yes / no', say: 'नहीं' },
  { id: 'Y5', group: 'Yes / no', say: 'ठीक है' },
  { id: 'Y6', group: 'Yes / no', say: 'सही है ना' },
  { id: 'Y7', group: 'Yes / no', say: 'yes', note: 'In English.' },
  { id: 'Y8', group: 'Yes / no', say: 'no', note: 'In English.' },
  // Commands
  { id: 'C1', group: 'Commands', say: 'वापस' },
  { id: 'C2', group: 'Commands', say: 'दोबारा' },
  { id: 'C3', group: 'Commands', say: 'छोड़ो' },
  { id: 'C4', group: 'Commands', say: 'मदद' },
  { id: 'C5', group: 'Commands', say: 'रुको' },
  { id: 'C6', group: 'Commands', say: 'मोबाइल नंबर बदलो' },
  // Hinglish
  { id: 'H1', group: 'Hinglish', say: 'मेरा mobile number है nine eight seven six five four three two one zero' },
  { id: 'H2', group: 'Hinglish', say: 'fixed deposit करना है' },
  { id: 'H3', group: 'Hinglish', say: 'withdrawal slip चाहिए' },
  { id: 'H4', group: 'Hinglish', say: 'मकान नंबर बारह, गली नंबर तीन, शिवाजी नगर, लखनऊ', note: 'In one breath.', core: true },
  // Behaviour
  { id: 'B1', group: 'Behaviour', say: '(stay silent)', note: 'Press Listen and say nothing. Note the error and when it came.', expectsError: true },
  { id: 'B2', group: 'Behaviour', say: 'मेरा नाम … रमेश कुमार', note: 'Pause for 2 seconds at the dots. Was the end cut off?' },
  { id: 'B3', group: 'Behaviour', say: 'मकान नंबर बारह … गली नंबर तीन … शिवाजी नगर … लखनऊ', note: 'Slowly, with natural pauses, as an elderly speaker would.' },
  { id: 'B4', group: 'Behaviour', say: '(mic blocked)', note: 'Block the mic (padlock icon → Microphone → Block), press Listen, then allow it again.', expectsError: true },
  // Anything else
  { id: 'X1', group: 'Free', say: '(anything)', note: 'Free test. Write what you said in Notes.' },
];
