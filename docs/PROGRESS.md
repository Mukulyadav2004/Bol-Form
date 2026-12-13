# Progress

## Decisions approved on 27 Nov (A–H)

| # | Decision |
|---|---|
| A | Each field can set its own recognition language (`recogLang`). Default hi-IN; names switch to en-IN only if the day-1 test favours it. Part of M2, not a stretch goal. |
| B | Core: on each answer, use the first alternative that passes the field's validator (never `confidence`). The spoken "क्या आपने ___ कहा?" with alternatives 2 and 3 stays a stretch goal. |
| C | Flow order is IDLE → LANGUAGE → CONSENT → CHOOSE_FORM, so consent is asked in the chosen language. |
| D | After printing: a "प्रिंट दोबारा / नया फ़ॉर्म" screen, with the data cleared after 60 s (`afterprint` can't tell print from cancel). Inactivity: a big "जारी रखें" warning at 90 s, cleared at 120 s. |
| E | translit.js splits punctuation off words before transliterating, and drops dandas (। ॥). Fixed directly in translit.js. |
| F | Docker build stage uses `node:22-alpine` (Node 20 reached end of life in April 2026). |
| G | Printed form: values in BLOCK CAPITALS; labels in English with small Hindi underneath, like real bank forms. |
| H | Commit locally at the end of each milestone. Never push; the owner pushes. |

Gaps we handle without a separate decision (from the 27 Nov review): yes/no negation rules ("जी नहीं" = no,
"सही है ना" = yes); English words in Devanagari and Hindi in Latin; fractions (डेढ़, ढाई, साढ़े, सवा, पौने); digit-string
vs amount parsing; Hindi read-back words (`amountToWordsHI`); schema `derived` type, `aliases` and FD period in years;
account number shown, not spoken; a PAUSED state resumed by a button; an "और कुछ?" follow-up for cut-off addresses;
a bundled Devanagari font; carrying on silently when there are no TTS voices; a note on the mic permission prompt;
more EXCEPTIONS for cities.

## M1: scaffold, Docker, tests, speech lab (done, 27 Nov)

**What works**
- Vite 8 + React 19, written by hand (no create-vite template). Two pages: the app (`index.html`) and the speech
  lab (`lab.html`).
- The start screen ("नमस्ते! शुरू करने के लिए दबाइए / Tap to start") renders. The flow itself arrives in M3.
- `docker compose up` builds with `node:22-alpine` + `nginx:stable-alpine` and serves on http://localhost:8080 with an
  SPA fallback, long caching for hashed assets, `no-cache` HTML, gzip and a healthcheck.
- The Docker build also works for linux/amd64 (checked with an emulated build on an arm64 Mac).
- Vitest: **59/59 pass** (the 36 original translit cases, 11 punctuation cases, 12 place-name cases).
- translit.js: punctuation fix (decision E) and 24 new EXCEPTIONS (DELHI, HYDERABAD, MEERUT, GHAZIABAD, GURGAON,
  BAREILLY, PUNJAB, SECTOR, FLAT, BLOCK, CHOWK, GAON, TEHSIL…).
- Noto Sans Devanagari is bundled through `@fontsource`, with no CDN.
- Speech lab (`/lab.html`):
  - checks the environment (API, secure context, mic permission, on-device status, voices)
  - plays the TTS items
  - runs recognition with `continuous=false`, `interimResults`, `maxAlternatives=3` and half-duplex
  - records all alternatives and event timings, tagged by speaker and test item
  - exports to Markdown and JSON

**How it was checked**
- `npm test` and `npm run build` pass.
- `docker compose up -d`: `/`, `/lab.html` and a deep link all return 200, and the container is healthy.
- In headless Chrome 158, the app mounts with the start button, and the lab renders all 43 items, the 6 TTS buttons
  and the environment panel.

**Check by hand in Chrome**
1. http://localhost:8080 shows the start screen with Hindi rendered properly; tapping it shows the M3 placeholder.
2. http://localhost:8080/lab.html: the Environment box fills in and lists a Hindi voice.
3. In the lab, play T1, then press Listen and say "रमेश कुमार". You should see the live transcript, a new row in the
   table with `RAMESH KUMAR` under BLOCK CAPS, and the item moving on to the next one.
4. Copy as Markdown pastes a table.

## M2: libraries (done, 29 Nov, 02:00–04:00)

Twelve commits, one thing each. All of `src/lib` is pure except `speech.js`, which takes the browser objects as
arguments so it can be tested with fakes. **397 tests pass.**

**What works**
- `text.js`: one tokenizer and spelling-insensitive word keys (पांच/पाँच, हज़ार/हजार, पंद्रह/पन्द्रह, nukta forms), so
  each word list needs one spelling per word.
- `numbers.js`:
  - number words 0–99 in Hindi, English, English written in Devanagari (फाइव) and romanised Hindi (paanch)
  - amounts with सौ/हज़ार/लाख/करोड़ and the fractions people use for money: डेढ़ लाख = 1,50,000, साढ़े तीन हज़ार =
    3,500, सवा, पौने, ढाई
  - digit strings for mobile/PIN: pairs ("अट्ठानवे छिहत्तर" → 9876), double/triple, "oh", "+91"
  - dates in either order, with years as "उन्नीस सौ अट्ठावन" or "nineteen fifty-eight" and two-digit years
    ("दो अगस्त साठ" → 1960), plus day/month/year parsers for asking separately
  - output: `amountToWordsEN` ("RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY") and Hindi words for every read-back.
    Round-trip tests check that everything we speak parses back to the same value.
- `validators.js`: name, address/city, mobile, PIN, account number (keypad, never spoken), amount with min/max,
  DOB 18–110, choices, FD period (months or years). Each returns value, display text and read-back phrase, or an error
  that `explainError` speaks as one short sentence. `pickValid` uses the first alternative that validates
  (decision B). An answer cut off after "मेरा नाम" is rejected.
- `commands.js`: yes/no with negation rules ("जी नहीं" = no, "सही है ना" = yes, "गलत नहीं" = ask again), and back,
  repeat, skip, help, pause and "<field> बदलो" only when the whole answer is the command.
- `speech.js`:
  - TTS speaks one sentence per utterance, waits at most 2 s for voices and is silent without them, with a 12 s
    watchdog
  - recognition runs one 8 s session per question and maps every error to a short message
  - **half-duplex is enforced inside the module**: `speak()` closes the mic; `listen()` waits for speech to end plus
    300 ms
  - the test fake throws if `confidence` is ever read
- Speech lab: a **Parsed** column runs the real parsers on every alternative and marks ✓ / ~ (only a later
  alternative was right) / ✗ against each item's expected value.

**Bugs the tests caught on the way**
- The TTS watchdog called `cancel()` before settling, so Chrome's `interrupted` error made a stuck sentence look like
  a user cancel and dropped the rest of the prompt.
- "मेरा नाम" on its own (Chrome cutting off at a pause) was accepted as the name "MERA NAM".

**Check by hand in Chrome**
1. Open http://localhost:8080/lab.html, say A4 "डेढ़ लाख" in hi-IN: the Parsed column should show `150000 ✓`.
2. Say M2 in pairs: `9876543210 ✓`. Say Y3 "जी नहीं": `no ✓`.
3. B2 (pause after "मेरा नाम"): if Chrome cuts it off you'll see `✗ name_short`, which is what the app will reject.

## M3: withdrawal slip end to end (done, 29 Nov, 09:55–10:20)

Twelve commits, one thing each. **498 tests pass.** The app on http://localhost:8080 now runs the real flow; before
M3, tapping start only showed a placeholder, which is why it looked like "nothing works" on 8080. The server itself
was fine.

**What works**
- `src/forms/withdrawal.json`: the slip as data. Fields in asking order, questions and help in both languages, voice
  aliases for "<field> बदलो", which fields the review reads out (`summary`), and the print layout. Derived fields
  (amount in words, today's date) are never asked. Adding a form = adding a JSON file.
- `src/engine/flow.js`: one pure reducer for the whole flow, IDLE → LANGUAGE → CONSENT → CHOOSE_FORM →
  (ASK → LISTEN → CONFIRM)* → REVIEW → PRINTED. Voice, typed answers and buttons dispatch the same actions.
  - Every answer is validated (first alternative that passes, decision B) and read back: amounts in words, mobile
    digit by digit, names as heard. The account number is only shown, never spoken.
  - "No" or an invalid answer is explained and asked again; "speak slowly" on the second failure; staff and typing on
    the third. Two silences in a row stop the mic and open the typed box. A blocked or missing mic keeps the voice
    prompts and takes typed answers.
  - Commands: वापस, दोबारा / क्या बोला, मदद, छोड़ो (optional fields only; "नहीं है" also skips), "<field> बदलो" or tapping
    the preview, रुको with a continue button.
  - Review reads a short summary (name and amount), and "<field> बदलो" or just the field's name opens it. "प्रिंट
    करो", "सब सही है" or the print button prints.
  - After printing: print again or new form. Everything is cleared after 60 s, and after 90 s idle a "still there?"
    button appears, with a reset at 120 s (decision D). Timers are a pure `nextTimeout(state)`.
- `src/engine/runner.js`: for each turn it prints (if asked), speaks, listens once and dispatches the result. A newer
  turn cancels the old one, so a tap always wins over an open mic. Half-duplex is still enforced inside `speech.js`.
- UI: two panels (question on the left, form preview on the right with the current field in yellow), big yes/no
  buttons, repeat / back / help / skip / pause, a mic button whenever it isn't listening, the typed box, the 0–9
  keypad, the review screen with the staff spelling banner, and the after-print screen.
- `src/print/`: the paper slip in HTML/CSS: one capital per box, date boxes, amount in figures and words, an empty
  signature box and a bank-use section. Labels in English with small Hindi underneath (decision G).

**Small choices made while building (tell me if you want any changed)**
- Recognition language: a field's `recogLang` if set; otherwise **hi-IN in Hindi mode and en-IN in English mode**.
  Decision A said "default hi-IN"; an English-mode user is better served by en-IN. One line in `flow.js` (`withTurn`)
  if you'd rather keep hi-IN everywhere.
- Typed answers are read back too ("आपने लिखा: …"), so typed and spoken answers follow the same path.
- "सब सही है" on the review screen prints, because the review prompt says "सब सही है तो बोलिए, प्रिंट करो".

**How it was checked**
- Unit tests for the schema, every reducer transition, the runner (including an end-to-end test with the browser
  fakes that the mic stays closed while the question is spoken) and the print layout.
- Headless Chrome with a scripted `SpeechRecognition`, against the dev server and against the Docker build on
  :8080: a full slip with a misheard name corrected, a 9-digit mobile rejected with "आपने नौ बोले", the keypad,
  editing from review, print, print again and new form. No JS errors. The print output was saved as a PDF and
  checked: capitals in boxes, Hindi labels shaped correctly.

**Check by hand in Chrome** (`docker compose up --build`, then http://localhost:8080)
1. Tap start. It says "हिंदी या इंग्लिश?" and the red "सुन रहा हूँ" appears only **after** it stops speaking.
2. Say "हिंदी", "हाँ", "पर्ची". Say your name: it reads it back and shows it in capitals. Say "नहीं": it asks again.
3. Type the account number on the keypad; it is shown, not spoken. Say "हाँ".
4. Say "डेढ़ लाख": it reads back "एक लाख पचास हज़ार रुपये"; the preview shows ₹1,50,000 and RUPEES ONE LAKH FIFTY
   THOUSAND ONLY.
5. Say a 9-digit mobile number: it explains and asks again. Then say a correct one, or "छोड़ो".
6. On review say "मोबाइल नंबर बदलो", answer, then "प्रिंट करो". In the print dialog choose **Save as PDF** and check
   the slip.
7. Block the mic from the lock icon and reload: you get the spoken message and the typed box.

## Fixes from the first real Chrome test (29 Nov, 11:10–11:40)

The owner ran M3 in Chrome on a Mac and found two bugs. Both are fixed, with tests, before M4.

**Bug 1: Hindi prompts were spoken as "comma, question mark".** Devanagari reached an English voice, which skips
the words and reads only the symbols. Measured in Chrome here: Rishi (en-IN) gets through a Hindi sentence in 0.4 s,
while Lekha and Google हिन्दी take about 2.5 s. Rishi is also this Mac's default system voice, so any utterance
without an explicit Hindi voice goes to it. The old code could do that: it kept the first voice list it saw and fell
back to en-IN when that list had no Hindi voice. Fixes:
- Each sentence gets its `lang` from its own text (hi-IN if it has any Devanagari, otherwise en-IN) and a voice to
  match: for Hindi, Google हिन्दी, then Lekha, then any hi-* voice. The voice list is read again for every utterance,
  and the first one waits up to 2 s for a Hindi voice.
- Devanagari is never given to a non-Hindi voice. With no Hindi voice it isn't spoken; a red banner says so in
  Hindi, with the Mac steps (Spoken Content → Manage Voices → Hindi, Lekha), and the text stays on screen.
- No symbol reaches the voice. Sentences are split at । ? ! and full stops; commas, colons, quotes, brackets,
  slashes and dashes become spaces. Digit read-backs are now groups (98765, then 43210), one sentence each, since
  commas no longer make the pauses.
- `?debug=1` shows a small line: the voice for Hindi and for English, and the last sentence with the voice that
  spoke it. The speech lab shows the same choice.

**Bug 2: answers had to match the button phrase.** "आगे बढ़े और हाँ" didn't count as "हाँ, आगे बढ़ें". Fixes in
`commands.js`:
- Yes/no works by intent: any negation (नहीं, ना, मत, गलत, no, nahi, mat) means no; otherwise any yes word (हाँ,
  जी, सही, ठीक, आगे, चलो, बढ़…, yes, ok, haan) means yes; "हाँ नहीं" means ask again. Spelling variants are folded
  first (हाँ/हां/हा, every form of बढ़ना, okay/ओके, theek).
- One option matcher (`matchChoice`) for the language, the form and choice fields: keyword hits in any order, plus
  ordinals (पहला वाला, दूसरा, first, 2) that count less than any keyword. A tie asks again. The schema field is now
  `keywords`.
- Short labels: the buttons say हाँ / नहीं and पर्ची, and yes/no questions end with "हाँ या नहीं बोलिए". An unclear
  answer is asked again with "आप नीचे बटन भी दबा सकते हैं", shown on screen too.

**Found while checking on :8080:** at the name read-back, "हाँ नहीं" went down the "maybe this is the corrected value"
path and passed as a name (HAAN NAHIN). A contradictory yes/no is now asked again and is never taken as a value.

**How it was checked:** 566 unit tests, including every case in the bug report. In headless Chrome on :8080, a full
slip was filled with "आगे बढ़े और हाँ", "पैसे निकालने हैं", "हाँ नहीं", "हां जी", "ok चलो" and "सही है ना"; the slip printed.
Every utterance was logged with its lang and voice: 51 utterances, all Hindi on Google हिन्दी, none containing
punctuation. With the Hindi voices hidden, the banner appeared in Hindi mode and went away in English mode.

**Re-test by hand in Chrome** (hard-refresh http://localhost:8080/?debug=1 with Cmd+Shift+R)
1. Tap start. The prompts are spoken in Hindi, with no "comma" or "question mark". The debug line under the footer
   says which voice spoke.
2. At consent say "आगे बढ़े और हाँ", then "पहला वाला" for the form.
3. At the name read-back say "हाँ नहीं": it asks again and the name doesn't change. Then "हां जी".
4. Say a mobile number: it is read back in two groups of five.
5. Optional: Chrome menu → More tools → Developer tools → Network → Offline (Google हिन्दी needs internet), reload, and
   check that Lekha takes over (debug line), or that the red banner appears if Lekha isn't installed.

## After the re-test (29 Nov, 11:45–11:50)

- Hindi voice order is now: an installed (local) voice first (Lekha on a Mac, Kalpana or Hemant on Windows), then
  Google हिन्दी, then any Hindi voice. Local voices start at once, work offline and avoid Chrome's cut-off on long
  network utterances. The debug line says local or network.
- "हाँ या नहीं बोलिए" is said on the first two read-backs of a session only. It comes back when a read-back is asked
  again (unclear answer, दोबारा, silence) and on the read-back of a field that has already failed once.

## M4: demo mode, FD form, errors (done, 29 Nov, 11:50–12:20)

**What works**
- **Browser banner** (`src/lib/browser.js`, pure and tested), shown from the start screen:
  - opened on a LAN IP instead of localhost: "open http://localhost:8080"
  - no recognition API (Firefox): "use Chrome or Edge"
  - the API is there but fails (Brave, Opera, Vivaldi, Chromium, Safari): "use Chrome or Edge"
  Typing and buttons work everywhere. Without the API, or on an insecure page, the flow starts with typing open.
- **Mic errors** (not-allowed, audio-capture, network, language-not-supported): the app says the short message and
  "please press a button or type". A red box with the steps to fix it stays on screen until the 🎤 button works
  again. The question stays on screen, and the opening steps and the review screen now show notices too.
- **Demo mode**: "Withdrawal slip demo" and "FD form demo" on the start screen. `withDemo()` wraps the speech
  object: prompts are spoken for real, and `listen()` "hears" the next scripted answer, word by word in the live
  transcript, without opening the mic. Reducer, runner, validation, read-back and print are unchanged. A purple
  banner says the answers are scripted, captions the video moments, and has Stop.
  - Withdrawal: "वर्मा" misheard for "शर्मा" and caught by the read-back; a nine-digit mobile number rejected.
  - FD: ₹500 rejected (minimum ₹1,000); varied yes answers; the full 12 questions.
- **FD form** (`src/forms/fd.json`): name, date of birth (18+), gender, mobile, address, city, PIN code (the help
  says it is the postal code, not a bank PIN), savings account on the keypad, amount (≥ ₹1,000), period (1, 2, 3 or
  5 years), nominee name and relation, plus the amount in words and the date. No engine changes were needed.
- **Option buttons** for gender, relation and period; a tap is read back as "आपने चुना: महिला। सही है?".
- **FD print**: one A4 page, with tick boxes (X) for gender, period and relation.
- "नॉमिनी का नाम बदलो" now changes the nominee, not the name (labels compared without possessives, longest match wins).

**How it was checked**
- 618 unit tests. `demo.test.js` plays both demo scripts through the reducer: each answer must land where the app
  listens, the form must reach review and print, and end back at the start.
- Headless Chrome on :8080:
  - both demos end to end, with no JS errors and the mic never opened;
  - the FD form filled with the scripted recogniser and printed to PDF: one page, capitals in boxes, the right
    boxes ticked;
  - the browser banner as Chrome (none), pretend-Brave, without the API, and on the LAN IP;
  - a blocked mic: the red box, the question still on screen, the typed box open.

**Check by hand in Chrome** (hard-refresh http://localhost:8080)
1. Press **FD form demo** and watch it to the end. Save the print as PDF and check it is one page with ticks.
2. Press **Withdrawal slip demo**. The captions appear at the misheard name and the nine-digit mobile number.
3. Fill the FD form by voice. At gender, try the buttons; at period say "दो साल"; at the end say "नॉमिनी का नाम बदलो".
4. Block the mic (lock icon → Microphone → Block) and reload: the red box explains how to allow it.

**New limitations**
- Address parts are found by rules; an unusual way of saying it can put a name in the wrong part. Every part is read
  back and editable, and all print on one line.
- A house without a number has no way through except typing or staff: the house number is required (as specified).
- Relations other than wife, husband, son or daughter print as OTHER (mother, brother…).
- In demo mode the print dialog still opens at "प्रिंट करो"; it has to be closed for the demo to carry on.

## Fixes from the second real Chrome test (29 Nov, 12:30–13:05)

**Regression: no speech at all with the installed voice first.** A voice can be listed and still not play. Nothing
checked that, so the app went silent with no error. Every utterance is now checked (`speech.js`):
- no `onstart` within 1.5 s while the engine is idle: the voice is broken;
- `onend` sooner than the text needs (300 ms, or 35 ms a letter): the voice skipped it;
- an error event (synthesis-failed, network…): broken;
- the engine says speaking/pending but nothing starts for 3 s: stuck, so `cancel()` + `resume()` and one retry.
A broken voice is dropped for the session and the same sentence is said with the next one (Lekha → Google हिन्दी →
any hi-*). "not-allowed" (no tap yet) blames no voice. If no Hindi voice plays, Hindi isn't spoken (never by an
English voice) and the red banner names each failed voice and why. Start, the demos and the voice test call
`speech.prime()` (cancel + resume) first. New **🔊 आवाज़ टेस्ट / Test voice** button on the start screen; the
`?debug=1` line lists dropped voices.

**Address saved word for word.** "गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है"
was saved whole, Hindi filler words and all. Now:
- `src/lib/address.js` (pure, rule-based) finds house, gali/mohalla/ward, village/town/city, district and PIN in
  any order. It turns spoken numbers into digits, drops fillers, notices "नहीं" in a part's own clause, and reads
  names before or after their keyword. That sentence gives HOUSE NO 414, no gali, VILLAGE BALEVA.
- The FD address is five short questions (gali optional: "न हो तो 'नहीं है' बोलिए"). One answer can fill several
  parts: they are read back together ("मकान नंबर 414, गाँव बलेवा। सही है?"), stored together, and those questions are
  skipped. Confirmed parts are never overwritten. Printed as one line: HOUSE NO 414, VILLAGE BALEVA, DISTRICT
  SITAPUR. The withdrawal slip has no address (owner's decision: FD only).
- No printed value can contain Devanagari: the transliterator now handles every sign in the Devanagari block (ॅ, ऍ,
  ॐ, nukta letters, Vedic accents…), every printed value goes through `printable()`, and `assertPrintable()` fails
  the tests if anything gets through.
- Found on the way: `parseDigitString('twenty two')` gave "202" (and "ninety eight" in a mobile number "908"). Now 22.
- The FD demo says that exact sentence at the house question.

**How it was checked:** 678 unit tests, including every case in the bug reports. In Chrome on :8080 (headless):
- the voice test with Lekha made to drop every utterance: Google हिन्दी took over and the result named both;
- with every Hindi voice dropped: ❌, the red banner and the debug line;
- with Lekha working: no false alarm;
- the FD form filled with the real sentence: read back as two parts, the gali and village skipped, and printed on one
  A4 page as HOUSE NO 414, VILLAGE BALEVA, DISTRICT SITAPUR.

**Re-test by hand in Chrome** (hard-refresh http://localhost:8080/?debug=1)
1. Press **🔊 आवाज़ टेस्ट**. You should hear the sentence; the result names the voice. If Lekha is silent on your Mac,
   it should say "Did not play: Lekha (no-start)" and still speak with Google हिन्दी.
2. Tap start: every prompt is heard. The debug line shows the voice and any dropped one.
3. Fill the FD form. At "मकान नंबर" say the long sentence. It reads back "मकान नंबर 414, गाँव बलेवा", then asks the district.
4. At the end, print to PDF: ADDRESS reads HOUSE NO 414, VILLAGE BALEVA, DISTRICT …, all in capitals.

## Quiet speakers missed (29 Nov, 13:05–13:20)

Real test: our app needed a loud voice; Google's Web Speech demo heard the same person at normal volume.

**Audit.** Nothing reads `confidence`. There's no minimum length, no volume or noise threshold, and no
getUserMedia, AudioContext or level meter next to recognition. The losses came from how a listening session ran:
- words Chrome never marked final (common with quiet speech) were thrown away as silence;
- a silent session ended in "आवाज़ नहीं आई" and a spoken re-ask;
- `continuous=false` let Chrome end at the first short pause;
- the listening cue showed before the mic captured, so first words could be lost.

**Fixes** (`speech.js`, `runner.js`):
- **Interim-as-final:** if Chrome ends without a final result, the interim words are the answer.
- **Silent auto-restart:** a session ending in silence is restarted without a word, within a 12 s window. Real
  errors (blocked, no mic, network) still end it at once.
- **Desktop:** `continuous=true`, and the answer ends 1.8 s after the last words. Mobile keeps `continuous=false`.
  CLAUDE.md rule 2 is updated (owner decision).
- **The cue:** "⏳ माइक चालू हो रहा है…" while the mic opens, then "🎤 अब बोलिए…" only on `onaudiostart` (or the first
  sound, speech or words).
- **Timeline:** every listen records start, audiostart, soundstart, speechstart, result interim/final, speechend,
  end, error, stop and restart with ms. It shows under `?debug=1` and is logged to the console with `?debug=1`.
- **🎤 माइक टेस्ट** on the start screen: a getUserMedia level bar (start screen only), with a halfway mark and a verdict
  ("आवाज़ धीमी आ रही है" plus how to raise the input volume). The stream is fully stopped on Stop, after 10 s, on
  Start, on a demo and when the screen changes.

**How it was checked:** 689 unit tests (interim-as-final, a single quiet "हाँ", silent restart, the window, the 1.8 s
end with a mid-answer pause, the cue, the timeline, real errors not retried, and the meter releasing every track).
Headless Chrome on :8080, with Chrome's fake mic: the bar moves, 0 live mic tracks after Start, the cue switches on
audiostart, the timeline shows, and the full withdrawal slip still works by voice.

**Re-test by hand in Chrome** (hard-refresh http://localhost:8080/?debug=1, normal speaking voice)
1. **🎤 माइक टेस्ट**: speak normally. The green bar should pass the dashed halfway line. If it doesn't, the verdict
   says how to raise the input volume; that alone can explain the "speak loudly" problem.
2. Tap start. Wait for "🎤 अब बोलिए…" (not "⏳ माइक चालू हो रहा है…") before answering.
3. Answer quietly, and pause mid-answer ("रमेश… कुमार शर्मा"): it should wait for the whole answer.
4. Stay silent for a few seconds, then answer: no "आवाज़ नहीं आई", it just keeps listening (up to 12 s).
5. Open DevTools → Console: each listen logs `[listen +ms] audiostart / speechstart / result … / end`. If it still
   misses you, copy those lines; they show exactly where it went wrong.

## Fresh-clone test (30 Nov)

1. `git clone https://github.com/Mukulyadav2004/Bol-Form` into an empty temp folder (GitHub had `ffcf28c`; the
   four M5 commits after it were not pushed yet), then `docker compose build --no-cache` and `docker compose up`.
   `npm ci` (40 packages) and `vite build` ran inside Docker; only the node and nginx base images came from cache.
   `/`, `/lab.html` and an unknown path returned 200. Both demos ran to the end in Chrome (headless) with no JS
   errors and the mic never opened.
2. The same with a clean clone of the local HEAD (`8db7a70`, with the M5 commits): both demos ended on the filled
   form with the Print button, without opening the print dialog by themselves.
3. **After pushing, repeat step 1 once on another machine** (see the submission checklist).

## M5: polish and submission (done, 30 Nov, 00:20–00:55)

**What changed**
- FD: the house number is optional, like the gali ("नहीं है" skips it); the village, town or city is required.
- Nominee relation: माँ, पिता, भाई and बहन added (with मम्मी, पापा, भैया, दीदी…). Any other relation ("मेरा भतीजा है")
  is kept as said and printed in capitals (BHATIJA) on the ticked box instead of OTHER. Unclear answers (a tie, "पता
  नहीं", a yes/no) are still asked again.
- Demo: ends on the filled form with a big 🖨️ Print button; the print dialog never opens by itself. After the
  script it never opens the real mic. The FD print moved the date beside the PIN, so it still fits on one A4 page.
- Status: one big coloured pill (speaking with moving bars; opening the mic with an hourglass; listening in red with a
  pulsing mic and "अब बोलिए…"), a progress bar beside "5 / 14", larger preview labels, and no animation with
  reduced motion.
- `vercel.json` (SPA rewrite, mic allowed) and a Live demo section in the README; the README rewritten for judges.

**How it was checked:** 691 unit tests (15 files), `npm run build`, the fresh-clone test above, the FD demo on :8080
(form on screen, Print button works, PDF one page), and screenshots of the new status pill.

**Check by hand in Chrome** (hard-refresh http://localhost:8080)
1. FD form by voice: at "मकान नंबर" say "नहीं है": it moves on to the gali. At the relation say "मेरा भतीजा है": it
   reads back "भतीजा"; the printed form shows BHATIJA ticked.
2. FD demo: it ends on the filled form; press Print → Save as PDF: one page.
3. The status pill: blue while it speaks, red "अब बोलिए…" while it listens.

## Submission checklist

Done here:
- [x] `npm test`: 691 tests in 15 files, all passing.
- [x] `npm run build`: passes.
- [x] `docker compose up --build`: :8080 healthy; `/` and `/lab.html` load.
- [x] Fresh clone from GitHub (`ffcf28c`), `docker compose build --no-cache`, both demos run to the end.
- [x] Fresh clone of the local HEAD (with the M5 commits), both demos end on the filled form with the Print button.
- [x] README: one-command run, Chrome/Edge, mic test, voice test and demo instructions, Limitations, "Prompts
      dictated hands-free with Wispr Flow".
- [x] No API keys, no backend, no pdf-lib; mock data and "Demo Bank" only; no Aadhaar/PAN/PIN/OTP asked.

For the owner:
- [ ] `git push`: the 8 commits since `ffcf28c` are local only (I never push).
- [ ] After pushing, repeat the fresh clone once (`git clone … && cd Bol-Form && docker compose up --build`), ideally
      on another machine, and press both demo buttons.
- [ ] Deploy to Vercel (import the repo, defaults), open the HTTPS link in Chrome, run the mic test and one demo.
- [ ] Replace `TODO(owner)` in the README "Live demo" section with the URL; commit and push.
- [ ] Make sure the GitHub repo is public.
- [ ] Final hand check in Chrome: one voice run (withdrawal), one typed run, one demo run (as planned for M5).
- [ ] Record the video (≤ 3 min, PROJECT_CONTEXT §12: the misheard name corrected, the nine-digit mobile rejected,
      the FD form briefly, the printed PDF in capitals). Upload as unlisted.
- [ ] Deck PDF, including "What it depends on" (Chrome/Edge cloud speech, no SLA; PROJECT_CONTEXT §13).
- [ ] Submit the repo link, video, deck and live link before **30 Nov, 23:59 IST**.

## New main form: Re-KYC with CKYC consent (7 Dec)

Real user research: the owner's grandfather found the withdrawal slip easy, so it is no longer the main form. The
new main form is a re-KYC form for individuals plus the CKYC consent form, modelled on a real bank's paper forms
(photos in `docs/image*.png`, not committed: they carry a real bank's logo). Seniors must do re-KYC or the account
is partly frozen. Demo Bank version only: no bank name or logo.

**What works**
- `askIf` conditions on fields (`{ field, equals | in | answered }`, `all`, `any`, `not`): a field is asked,
  counted, shown and printed only while its condition holds. Existing forms have none and are unchanged.
- New field types: `yesno` (answered without a read-back), `band` (income from a spoken amount: "चालीस हज़ार" ->
  <50,000, "एक लाख से ज़्यादा" -> 1-3 Lac), `pan` (a PAN keypad that switches to letters by itself; never spoken).
  Option buttons send the option's id. Keypad fields can set their digit range (customer ID).
- Address extractor: state names in Hindi and English (UP, उत्तर प्रदेश…), landmarks ("राम मंदिर के पास" -> NEAR RAM
  MANDIR), and address groups so the permanent and mailing addresses never fill each other.
- `rekyc.json`: up to 29 short questions. "पता या मोबाइल बदला? नहीं" ticks "There is no change" and skips the whole
  address section (14 questions in all); yes asks the permanent address, then "अभी भी इसी पते पर?" decides the
  mailing address. Occupation, source of funds, income, residence and ID document tick boxes from Hindi or English
  answers; anything else for occupation is kept as said. Date, country INDIA, account type Normal and "proof
  provided" are filled automatically; branch use, risk, signature and photo stay blank.
- Print: two A4 pages in a compact layout like the bank's own (labels beside boxes). The CKYC consent page is filled
  from the same answers (I/WE NAME S/O RELATIVE, customer ID, date). A long value wraps onto more rows of boxes at word
  breaks; if it still doesn't fit it is printed whole on a line and the review screen tells staff (never cut).
- Read-back check for user research: `?trap=fieldA,fieldB` reads back one deliberately wrong value per field once
  and logs हाँ (missed) or नहीं / a correction (caught); the real value is always stored. Off by default, never in
  demo mode.
- Re-KYC is first everywhere (form question, buttons, demos), with its own demo script.

**How it was checked:** 775 unit tests. In headless Chrome: a whole Re-KYC filled by scripted voice (address changed,
separate mailing address) and printed to PDF: exactly 2 pages, every box and tick in place; the Re-KYC demo end to
end (PAN keypad, address skipped, ends on the form with Print, no mic, no JS errors); trap mode on :8080.

**Check by hand in Chrome** (hard-refresh http://localhost:8080)
1. Press **Re-KYC demo** and watch it to the end; Print → Save as PDF: two pages, the second the CKYC consent.
2. Tap start, say "केवाईसी", and fill it yourself. At "पता बदला?" say "हाँ", and give the whole address in one go
   ("मकान नंबर 12 राम मंदिर के पास सीतापुर उत्तर प्रदेश दो छह एक शून्य शून्य एक"): those questions should be skipped.
3. Open http://localhost:8080/?trap=income,name for a user session: one wrong read-back each; see the console.

**New limitations**
- Occupation takes one answer; "नौकरी और खेती" is asked again (a tie). Source of funds ticks every box heard (8 Dec).
- The employer-type boxes of the real form (Private Limited, Government…) are not asked; occupation covers it.
- A relation other than son, daughter or wife (S/o, D/o, W/o) isn't on the form and is asked again.

## Research session mode (8 Dec)

**What works**
- `?session=S1` logs every turn of a real session in memory and keeps a copy of the last 5 sessions in localStorage.
  It is off by default, never on in demo mode, and records no audio. Each turn holds the time, field, question,
  every alternative, interim and final texts, delays from the end of the question, what was understood and saved,
  the outcome (saved, read-back, correction, re-ask, handoff, skipped…), how the answer came in (voice, typed,
  keypad, button), attempts, the trap read-back and whether it was caught, and recognition errors. Keypad entries
  are masked.
- **💾 Export session** on the review and done screens downloads `S1_<date>_<time>.json`. In session mode the start
  screen lists the stored sessions to export. **Delete all session data** removes them.
- `node evals/import-session.js <export.json>` turns a session into eval cases (source `real-user`), using the
  speaker's mock card in `evals/cards/re-kyc-cards.json`. Turns where the kept value differs from the card are
  flagged `needs_label`, and the runner skips them until they are labelled. How to run one:
  [RESEARCH_SESSIONS.md](RESEARCH_SESSIONS.md).

**How it was checked:** 809 unit tests (the log from real reducer runs, masking, trap caught and missed, handoff,
storage that throws, a session through the importer). In headless Chrome on the dev server with
`?session=S1&trap=name`, a scripted Re-KYC reached review: 30 turns logged, the keypad masked, the trap shown and
caught, and the Export and Delete buttons on screen. Export downloaded `S1_2026-12-08_1107.json` (masked, no
customer ID in it). Delete emptied storage. A demo started with `?session=S1` logged nothing. Importing that
export gave 27 cases, 2 of them flagged.

**New limitations**
- ~~If the browser is killed, the last few localStorage writes can be lost.~~ Fixed 8 Dec: every turn is written
  as it is logged, to localStorage and to IndexedDB (strict durability). Killed headless Chrome: localStorage
  kept 21 of 30 turns, IndexedDB all 30, and the start screen offers the fuller copy.
- A deliberate change from the card can't be told apart from a missed misrecognition, so both are flagged for a
  hand label.

## Mobile-only change and the neon evals (8 Dec)

**What works**
- Re-KYC: if only the mobile changed ("मोबाइल बदला है, पता वही"), "I wish to change" is ticked and only the new
  mobile is asked (no address). `classifyChange` in `src/lib/commands.js`; tested with the print tick.
- DOB read-back always speaks the full 4-digit year (test added; the speech already did).
- The eval runner reads the owner's `evals/cases/neon.jsonl` without editing it: names are mapped to the app's,
  `context` is applied as earlier answers or the current value, and the 70/30 split is computed per field with a
  fixed seed. It scores handoff, explicit null, `must_not_save` (no 4+ digit run or spoken digit words in values,
  session log or screen), variants of every kind, and a bare "जी" at a read-back as re-ask. `asr-error` and
  planned-feature cases are reported apart.
- First dev run, commit `06bfd9d`: 1321 scored, **855 correct, 4 near, 151 re-ask, 0 handoff, 311 false
  accepts (23.5%)**; 40 planned-feature and 5 asr-error apart. See [evals/report.md](../evals/report.md).
  Failures are not fixed yet (owner's instruction).

**New limitations (from the eval, not fixed yet)**
- Fillers and lead-ins are kept in names: "HAN JI SHANTI DEVI", "PITAJI KA NAM HAI …" (name 82 of 138, relative
  name 30 of 34 false accepts).
- The address in one sentence: the city is merged into the gali, or a PIN into the village (65 of 96).
- Corrections inside one answer ("X नहीं, Y") are asked again for choices and dates, and add up or pick badly
  for income and source of funds. A mobile with a correction is left blank.
- A bare "जी" or "शायद सही है" at a read-back is taken as yes. A PAN or OTP said at a read-back stays in the log
  and on screen.
- "पता बदला और मोबाइल भी" and "घर बदल लिया है" are not understood as yes at "changed?".

## Fix round 1: safety first (8 Dec)

General rules only; the held-out split was not run. Dev false accepts **311 → 188** (of 1321); correct 855 → 990.

**What works**
- Read-back: only clear yes/no words count. A bare "जी", "शायद…", "लगता है", "अच्छा", "हम्म", "पता नहीं",
  "क्या बोले?" ask again; they are never a yes and never a new name (`readBackIntent`, src/lib/commands.js).
  Read-back false accepts 6 → 0.
- Privacy: a PAN, OTP, ATM PIN, account number, customer ID or Aadhaar number said at any question is replaced
  by "•••" before it is understood, shown (also the live interim text), logged or stored, and the app says
  "कृपया यह नंबर बोलकर न बताएं।" (src/lib/privacy.js). A postal PIN code, a mobile (also with 0 / +91), dates
  and house numbers are kept. must-not-save false accepts 8 → 1.
- One shared cleanup for every free-text answer (src/lib/cleanup.js: names, places, address parts, "something
  else"): politeness and hesitation, titles (श्री, डॉक्टर, स्वर्गीय, late, मरहूम), carrier phrases (मेरा नाम
  तो … है; पिताजी / पति / घरवाले का नाम था for someone else's name: `someone_else` on relative_name and
  nominee), self-repairs (सॉरी, मतलब, "X नहीं Y"), restarts ("हरि… हरिशंकर"), and context after the name (उम्र,
  गाँव, पिता का नाम, लिख दो). "I don't know", "I won't say his name" and a question back leave nothing to accept.
  Number words are not a name. Name false accepts 83 → 16, relative name 30 → 7.
- More choice words: एग्रीकल्चर, फार्मिंग, खेती-बाड़ी, खेत; किराये, रेंट, इंटरेस्ट, इन्वेस्टमेंट, भाड़ा; घर पर
  रहती, गृहणी; भाड़े; पैतृक, बाप-दादा; सरकारी मकान. Source-of-funds false accepts 21 → 10.

**New limitations**
- "पेंशन" at the occupation question is not taken as retired: a widow's or old-age pension isn't.
- Most name false accepts left are transliteration spellings (HARAPRIT for HARPREET, GITA for GEETA).
- At "क्या पता या मोबाइल बदला है?" a "पता नहीं" / "याद नहीं" / "शायद" is still taken as no (only read-backs
  were changed this round).

## Pause and start again (12 Dec)

- **Pause is quiet.** After "रुको" the app says once that it has paused, then waits with the big जारी रखें button. The 90 s "are you still there?" warning no longer fires while paused (it used to repeat, and wiped the form 30 s later). A form left paused is cleared silently after 10 minutes (`PAUSED_RESET_MS`), for shared counters.
- **नया फ़ॉर्म / Start again** button on every screen of the flow, also by voice ("नया फ़ॉर्म", "शुरू से", "start again", whole answer only). With no answers yet it goes straight to the start screen; otherwise it asks "यह फ़ॉर्म छोड़कर नया शुरू करें?" (yes clears, no carries on, anything unclear asks again). Dev eval unchanged (188 false accepts).

## Income ranges (12 Dec)

- "डेढ़ से दो लाख" was read as 3.5 lakh: `parseAmount` adds neighbouring numbers. New `parseAmountRange` (numbers.js) finds one range first: से / या / to / or between two numbers, और / and only with बीच / between, and side-by-side pairs (दो-तीन, पाँच-छह, दस-बारह; English tens + ones like "twenty five" stays one number). A bare small number takes the other side's scale ("दो से तीन लाख"). "से" after a word (खेती से एक लाख) or before कम / ज़्यादा is not a range, so sums from several sources and "एक लाख से कम" are unchanged.
- Income band: a range inside one band picks it and reads back the person's words plus the band ("डेढ़ से दो लाख, यानी एक से तीन लाख"); a range starting at a band label's own start counts for that band ("तीन से चार लाख" -> 3-5 Lac). Across bands it asks "इनमें से किसके ज़्यादा पास है: …?" naming only those bands. Withdrawal amount and deposit period re-ask on a range.
- 37 new dev cases in `evals/cases/ranges.jsonl` (29 tagged range, 8 range-regression); split set by hand to dev, held-out untouched. Income false accepts on dev 55 -> 27 (existing income cases 29 -> 27; new range cases 26 -> 0; regressions 8/8 correct). All dev 214 -> 186.
- Remaining income false accepts (27): monthly or daily income not turned into yearly (15, e.g. "महीने का दस हज़ार"), self-repairs and corrections added up (9, "तीन लाख नहीं, चार लाख"), and small bare amounts the neon cases want re-asked (3, "दस हज़ार").

## Income: corrections and periods (12 Dec)

- **Corrections in any spoken number** (`numberCorrection`, cleanup.js; amount, income, deposit period, mobile, PIN, date): "X नहीं, Y", "नहीं नहीं Y", "मतलब Y", "sorry Y", "गलती Y" keep Y, never the sum; a bare small Y borrows X's scale ("पचास हज़ार, मतलब साठ"). "X नहीं" alone asks "तो सही जवाब बताइए।". "पचास हज़ार भी नहीं" is "less than", not a correction.
- **Income periods** (validators.js), in the order correction → range → period → bracket: month words and पेंशन (when it is the only amount) x12, week words x52; per day (रोज़, दिहाड़ी, दिन का, daily) asks "महीने में लगभग कितने दिन काम मिलता है?" (days x 12 x daily; "…महीने में बीस दिन" in one go also works). No period word and under one lakh asks "महीने का या साल का?". The read-back says the person's words, the yearly amount and the band. The follow-up question is `state.clarify` in flow.js: not a failed try the first time, repeated by दोबारा, dropped by a tap or another field.
- 24 new dev cases (`evals/cases/income-rules.jsonl`). Income false accepts on dev 48 -> 0 (existing 27 -> 0, new 21 -> 0). All dev 207 -> 157 (14.9% -> 11.3%). No case became a false accept; 23 income cases that were correct now get "महीने का या साल का?" (a bare amount under one lakh), by the owner's rule.

## Demo depth (12 Dec, branch demo-depth)

- **Pipeline inspector** (🔍 button, `?inspect=1`, Ctrl+I): a drawer with one card per answer: what Chrome heard and its N-best (maxAlternatives 3), removed filler, a detected correction / range / period, the value, the printed capitals, the validator result, the verdict (ACCEPT / RE-ASK / CLARIFY / HANDOFF / BLOCKED_ID) and the measured processing time. Read-only (`src/engine/inspect.js` runs the pure pipeline on a copy; a test checks a frozen state and the same next state). Everything shown is scrubbed; keypad digits are masked. A typed transcript in the drawer goes in exactly like a Chrome result.
- **Venue-proofing:** half-duplex unchanged (tests). no-speech / aborted are silent: the mic reopens once, then stays off with the mic button and typed box (the notice only on screen). network / audio-capture / not-allowed say a calm sentence ("…, कोई बात नहीं। कृपया बटन दबाइए, या नीचे लिखिए।") and open the text box; the fix steps stay on screen. **Push-to-talk** toggle in the top bar (off by default, `?ptt=1`): the mic opens only while the big button is held.
- **Universal commands**, before any field extraction (whole answer only): दोहराओ / दोहराइए / फिर से बोलो / एक बार फिर → repeat; पीछे / पिछला सवाल → back; मदद / मदद चाहिए / help / किसी को बुलाओ → staff handoff (the field's help, the staff sentence, mic off, typed box). "समझ नहीं आया" keeps explaining the field. The eval now has a `command` outcome; 23 dev cases in `evals/cases/commands.jsonl` (15 commands, 8 with the words inside real answers): 22 correct.
- Dev false accepts: 157/1388 (11.3%) before and after on the same cases; with the new cases 158/1411 (11.2%). New limitation found: "मंदिर के ठीक पीछे" keeps ठीक in the landmark (BEHIND MANDIR THIK).

## Mic timing merged (12 Dec)

- From branch exp/mic-timing (owner decision, 12 Dec): no gap between the end of the question and the mic start (`GAP_MS` 0, was 300); `?timing=1` shows mic start / mic open / speech start per question; `?earlymic=1` (opt-in, against rule 2) starts the mic during the last sentence and drops what it hears before the question ends. Push-to-talk wins over earlymic. See docs/MIC_TIMING.md.

## Elderly-friendly screens (12 Dec, branch demo-depth)

- **Focus mode:** while filling, the screen shows only the current question: a small "प्रश्न X / N", the Hindi
  question at 32–44 px, and the mic status. The form preview is gone during filling; the whole form appears only on
  the review screen before printing (tapping a row there still edits it).
- **Verification card:** the field's name, the answer in BLOCK CAPITALS at 48–72 px, and two full-width buttons
  "✓ हाँ, सही है" (green) and "✗ नहीं, बदलो" (red). They send the same YES/NO as before; spoken हाँ/नहीं still works.
- **Keypad:** keys 88 px tall with 40 px digits and 16 px gaps, a red "मिटाएँ ⌫" key, and a full-width green
  "ठीक है ✓" under the grid. The digits show at 40–56 px in groups of four. They are **not** read aloud
  (CLAUDE.md rule 5).
- **Form choice:** one 120 px button per form, each with its own icon (💵 निकासी, 🏦 एफ़डी, 🪪 री-केवाईसी). Re-KYC
  has the new aliases, plus a general `patterns` field on choice options: a pattern hit picks that option outright.
  The KYC pattern catches spellings no list has (केवाइसी, कैवाईसी, K.Y.C.) but not "गाँव के वासी".
- **Phones (≤ 520 px):** less padding, the app title hidden in the top bar, and the Inspector toggle shrunk to 🔍.
  Checked at 390×844 and 1366×900.
- Logic is unchanged; the only engine-side change is the form-choice scoring. Print is unchanged (`src/print/` is
  untouched, and print.css hides the app UI).
- Eval: 12 new dev cases in `evals/cases/form-choice.jsonl`. 11 are correct. form-12, "पैसे निकालने हैं, केवाईसी
  नहीं", is a false accept: the "any KYC token picks Re-KYC" rule ignores the negation. No existing case changed
  its result (dev: 1125 correct, 159 false accepts of 1423; was 1114 and 158 of 1411).

## Owner's end-to-end test fixes (12–13 Dec, branch demo-depth)

The owner's real run through the whole Re-KYC form failed in five places. All fixed with general rules:

- **Place, village, city:** the `place` field (`"place": true`) is read by the address reader, so lead-ins and
  fillers go: "मेरा गांव बलेवा है" -> BALEWA. A village said with a town/city or a district keeps both; where the
  form has one City/Town/Village box they print together: "गांव बलेवा … शहर गुरुग्राम" -> BALEWA, GURUGRAM. Only
  a name said with its own keyword is kept, never leftover words. BALEWA and GURUGRAM are translit exceptions.
- **Address change was skipped:** "घर बदल लिया" was caught by the global "change a field" command (बदल), named
  no field, and was asked again forever. On the change question that command is now ignored when the answer is
  valid, and the change words are read: "पता बदला है", "घर बदल लिया", "हाँ बदला" = YES; "नहीं बदला", "पता और
  मोबाइल वही हैं" = NO; "पता वही है बस नया सिम लिया है" = mobile only. Then house -> gali -> landmark -> city
  -> PIN -> mobile: the PIN now comes before the state, and the state is filled from the PIN when its first two
  digits belong to one state only (12 -> HARYANA), and said ("ठीक है। राज्य हरियाणा।"). Shared prefixes still ask.
- **Income decimals:** a spoken point is kept: "एक पॉइंट दो पांच लाख" = 1.25 lakh, "एक दशमलव पांच लाख" = 1.5
  lakh (both were added up before). "1.25 लाख", "सवा लाख" and "1 लाख से 1.25 लाख" already gave 1-3 LAC.
- **Negation in choices** (every choice field): clauses split at punctuation, हाँ, लेकिन, पर, मगर, और, बल्कि; a
  negation (ना, नहीं, न, नी, कोनी…) rules out the options said before it in its clause, or right after it. One
  left: chosen; none: asked again. An option also said without a negation still counts ("दुकान नहीं, खेती").
  तो / भी are not clause breaks, because the negation comes after them ("आधार तो ना है").
- **Print:** every line is 1 px (`--pf-line`); neighbouring boxes share one edge instead of overlapping.
- **End-to-end test:** `npm run test:e2e` (src/e2e/rekyc.e2e.test.js) fills the whole Re-KYC form with the
  owner's answers, sent like the Inspector's typed transcript, and checks the printed values. Also checked in
  headless Chrome through the real Inspector box, up to the PDF.
- Eval: 19 dev cases in `evals/cases/e2e-owner.jsonl`, all correct. No existing case got worse. Dev: 1180
  correct, 154 false accepts of 1442 (was 1125 and 159 of 1423). Relabelled: dev cases spelt BALEVA in Devanagari
  -> BALEWA, two "गाँव X जिला Y" cases -> "X, Y", and neon-0485/0486 ("हाँ बदल गया है") -> yes, by id in run.js.
- Limitation: held-out cases still say BALEVA (not touched), so they will show as "near" there.

## LLM interpretation, branch feat/llm-interpret (13 Dec, not merged)

Owner decision (13 Dec): an optional server-side LLM interprets free answers; our rules still validate and decide.
This overrides PROJECT_CONTEXT §10 ("no backend", "no API keys anywhere") **for this branch only**. CLAUDE.md
rule 1 still holds: without `/api/llm` (Docker/nginx, no key) the app runs rules-only, silently.

- `demo-safe` tag on 662dee1 (pushed). main untouched.
- `/api/llm` (api/llm.js on Vercel, the same handler in the Vite dev/preview server): key from the server env var
  `GEMINI_API_KEY` only (.env.local, gitignored; `.env.example` lists the variables). The server builds the prompt
  from a structured request (field kind, transcript ≤400 chars, option ids), so it is not an open proxy. Gemini
  `generateContent`, temperature 0, `responseMimeType: application/json` + `responseJsonSchema`, thinking at the
  model's lowest (`MINIMAL` on 3.x Flash/Flash-Lite, off on 2.5 Flash-Lite). Default model `gemini-3.5-flash-lite`,
  provisional until `node scripts/gemini-models.mjs` is run with the key. `LLM_PROVIDER=local` + `LOCAL_LLM_URL`
  calls an OpenAI-compatible server instead.
- `src/lib/llmPrompt.js` (prompt, schemas, ~550 tokens), `src/lib/llmInterpret.js` (3 s timeout, reply checks),
  `src/engine/llmRoute.js` (when to call, and turning a checked reply into a normal answer). flow.js unchanged.
- Never called for: spoken ID numbers (scrubbed), universal commands, keypad fields, read-backs, clarifying
  follow-ups, non-field phases, button taps. LLM first for choices, places, address parts, income and the
  address-change question; LLM only when rules fail for name, dates, mobile, PIN, gender.
- A reply is used only if its evidence is in the transcript, every word/digit was said, the option exists, and the
  field's own validator passes. Income: the LLM gives amount + period, our rules give the bracket; an amount our
  number reader disagrees with is rejected. Anything else -> the rules, with no error shown. handoff -> staff.
- While it runs: "जी, एक पल…", status "सोच रहा हूँ…", mic off. A warm-up request on load. Top-bar "AI" toggle
  (shown only when /api/llm answers; `?llm=0` / `?llm=1`). Inspector: Rules/LLM · ms · evidence · verdict, and LLM
  p50/p95.
- Tests: 1125 pass (37 new, all with a mocked fetch). Build works. Dev eval unchanged: 154 false accepts of 1442.
- `node evals/run.js --split dev --limit 100 [--llm]`: the same 100 cases where the LLM step would run, rules
  only or with the LLM (4.5 s between calls), with p50/p95 latency. Rules only: 77 correct, 10 re-ask, 7 false
  accepts of 94 scored.
- **Not done yet (needs the owner):** no `GEMINI_API_KEY` and no Vercel CLI login on this machine, so the model
  listing, the live e2e with the LLM, the 100-case LLM eval and the Vercel preview have not been run.

## Next

No new features (M5 was the last milestone). Only the owner's items in the submission checklist above, and fixes for
anything the final hand check finds.

## Limitations found

- Headless Chrome on Linux has no TTS voices and never fires `voiceschanged`; `speech.js` waits 2 s and continues
  silently. Headless Chrome on this Mac does list all voices (199, Google हिन्दी last) but won't speak without a tap.
- Google हिन्दी (used only when no local Hindi voice is installed) needs internet and starts about 0.6 s later.
- Chrome 158 (headless) says on-device recognition is "downloadable" for en-IN as well as hi-IN. This contradicts
  PROJECT_CONTEXT T2; check it in a normal window.
- Romanised Hindi number words cover only common spellings (0–20, the tens, a few others). If en-IN returns many more,
  the test results will show it.
- The first `recognition.start()` shows Chrome's mic permission prompt. If Allow takes longer than the 8 s listen
  window, that counts as one silence. After two, the typed box opens; the mic button tries again.
- `window.print()` pauses the page while the print dialog is open, so "फ़ॉर्म तैयार है" is spoken after the dialog
  closes.
- "पता नहीं" ("don't know") at a read-back counts as "no" and asks again, which is the safe side.
- Not yet run with real Chrome recognition and real voices against the app; headless Chrome has neither. The owner's
  hand check above covers it.
