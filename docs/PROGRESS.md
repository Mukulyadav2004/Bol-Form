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

## Next

1. **Owner:** run the day-1 test in `docs/TEST_NOTES.md` and paste the results there.
2. **M2:** `speech.js`, `numbers.js`, `validators.js` and `commands.js`, with unit tests. The word lists will come
   from the test results.

## Limitations found

- Headless Chrome has no TTS voices and never fires `voiceschanged`, so `speech.js` needs a timeout and a silent path.
- Chrome 158 (headless) says on-device recognition is "downloadable" for en-IN as well as hi-IN. This contradicts
  PROJECT_CONTEXT T2; check it in a normal window.
