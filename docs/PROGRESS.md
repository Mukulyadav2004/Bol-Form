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

## Next

1. **Owner:** run the short day-1 test (`docs/TEST_NOTES.md`); every ✗ or ~ becomes a test case.
2. **M3:** withdrawal slip end to end.

## Limitations found

- Headless Chrome has no TTS voices and never fires `voiceschanged`. `speech.js` now waits 2 s and continues silently.
- Chrome 158 (headless) says on-device recognition is "downloadable" for en-IN as well as hi-IN. This contradicts
  PROJECT_CONTEXT T2; check it in a normal window.
- Romanised Hindi number words cover only common spellings (0–20, the tens, a few others). If en-IN returns many more,
  the test results will show it.
