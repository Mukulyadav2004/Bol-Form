# Plan for 29 Nov (submission day)

Goal: finish the app today, test it, record the video, write the deck, and **submit tonight**. 30 Nov is buffer only.

## Rules for the day

1. **Hard app freeze at 17:00 IST.** After that, bug fixes only. The video and deck need the evening.
2. **One thing per commit.** Each commit holds one feature together with its tests, and tests pass before every
   commit. Prefixes: `feat` / `fix` / `test` / `docs` / `style` / `chore`. Claude commits locally; the owner pushes.
3. **`docker compose up` is checked at the end of every milestone**, not only at the end of the day.
4. **The speech test doesn't block building.** The word lists cover all four forms up front (Hindi in Devanagari,
   English in Latin, English in Devanagari such as फाइव, Hindi in Latin such as paanch). Test results become one or two
   `fix(numbers)` commits.

## Timeline (IST)

If the start slips, shift the clock. The order and the 17:00 freeze matter more than the exact times.

| Time | Claude builds | Owner does |
|---|---|---|
| 02:00–04:30 | **M2**: pure libraries and tests (no browser needed) | Sleep |
| 09:00–09:45 | — | Check M2 in the lab. Run the **short speech test**: Steps 0–2 yourself, then the core set with 1–2 family members (ideally one aged 60+). Paste the results into `docs/TEST_NOTES.md`. |
| 09:45–12:45 | **M3**: withdrawal slip end to end | Create the **public GitHub repo**, first push |
| 12:45–13:15 | `fix(numbers)` from the test results | Check M3 in Chrome (20 min) |
| 13:15–15:15 | **M4**: demo mode, FD form, error handling | Review the deck draft |
| 15:15–16:30 | **M5**: elderly UI pass, fixes from testing | Full test pass: one voice run, one typed run, one demo run |
| 16:30–17:00 | Fresh-clone Docker test, final README | Push. **App freeze.** |
| 17:00–19:30 | Bug fixes only | **Record the video**, edit, upload to YouTube as unlisted |
| 19:30–22:00 | Final deck text, README links | **Finish the deck PDF** |
| 22:00–23:00 | — | Optional live link, final checklist, **submit** |
| 30 Nov | Buffer only | |

## Commits

### M2: libraries (pure, unit-tested)
- [x] `feat(text): shared tokenizer and spelling-insensitive word keys`
- [x] `feat(numbers): Hindi and English digit and number-word tables 0–99`
- [x] `feat(numbers): parse amounts with सौ/हज़ार/लाख/करोड़ and fractions (डेढ़, ढाई, साढ़े, सवा, पौने)`
- [x] `feat(numbers): parse digit strings for mobile and PIN (pairs, double, triple)`
- [x] `feat(numbers): amountToWordsEN (Indian system) and Hindi words for read-back`
- [x] `feat(numbers): parse dates (Hindi and English months, two-digit years)`
- [x] `feat(validators): mobile, PIN, DOB 18–110, amount range, name length`
- [x] `feat(commands): yes/no with negation rules, global commands, field aliases`
- [x] `feat(speech): TTS with voice-loading timeout and watchdog`
- [x] `feat(speech): one-shot recognition with listen timeout and error mapping`
- [x] `feat(speech): half-duplex controller (speak → 300 ms → listen)`
- [x] `feat(lab): show the parsed number, date or yes/no for each transcript`
- [x] `docs: M2 progress`

### M3: withdrawal slip end to end
- [x] `feat(forms): withdrawal slip schema`
- [x] `feat(engine): opening states IDLE → LANGUAGE → CONSENT → CHOOSE_FORM`
- [x] `feat(engine): field loop ASK → LISTEN → CONFIRM with validation and retries`
- [x] `feat(engine): global commands back, repeat, skip, help, change field`
- [x] `feat(engine): effect runner connecting the reducer to speech.js`
- [x] `feat(ui): two-panel layout with form preview and question panel`
- [x] `feat(ui): big yes/no/repeat/back buttons and typed fallback`
- [x] `feat(ui): on-screen keypad for the account number`
- [x] `feat(ui): review screen with tap-to-edit and the staff spelling banner`
- [x] `feat(print): withdrawal slip print layout in BLOCK CAPITALS`
- [x] `feat(engine): after-print screen and inactivity reset`
- [x] `docs: M3 progress`

### M4: demo mode, FD form, errors
- [x] `feat(ui): "Use Chrome or Edge" banner`
- [x] `feat(ui): mic error messages with steps to fix, on every screen` (network, not-allowed, no-speech, audio-capture)
- [x] `feat(demo): scripted demo through the same engine` (includes one misheard answer corrected and one invalid
      mobile number rejected: the two video moments)
- [x] `feat(forms): FD opening form schema`
- [x] `feat(ui): big buttons for choice and period questions`
- [x] `feat(print): FD print layout with tick boxes`
- [x] `feat(demo): FD demo script`
- [x] `docs: README for demo mode, the FD form, browsers and voices`
- [x] `docs: M4 progress`

### M5: polish
- [x] `feat(forms): house number optional, like the gali`
- [x] `feat(forms): more nominee relations; any other relation printed as said`
- [x] `feat(demo): end on the filled form with a big Print button`
- [x] `style: status indicators and an elderly UI pass` (pill indicators, progress bar, sizes, reduced motion)
- [x] `fix: …` (one commit per bug found in testing: voices, matching, quiet speech, addresses; see PROGRESS)
- [x] `docs: fresh-clone test results`
- [x] `chore(deploy): vercel.json and a Live demo section in the README`
- [x] `docs: README for submission`
- [x] `docs: M5 progress and submission checklist`

## If we fall behind, cut in this order

1. Live link
2. Inactivity warning (keep the plain 2-minute reset)
3. The "रुको" pause state
4. The "और कुछ?" address follow-up
5. FD print layout (FD stays on screen and in demo mode)

**Never cut:** the withdrawal voice flow, read-back, typed fallback, keypad, review screen, printing in capitals,
demo mode, `docker compose up`.

## Video (≤ 3:00), 17:00–19:30

- **Tool:** OBS (free), with screen capture plus desktop audio (so the app's voice is recorded) plus your mic. Make a
  10-second test recording first.
- **Shots** (PROJECT_CONTEXT §12):
  - 0:00–0:20: the problem (text on screen and voiceover)
  - 0:20–1:50: the withdrawal slip filled in Hindi by real voice, with one misheard answer corrected and one invalid
    mobile number rejected
  - 1:50–2:30: the FD form briefly, then the review screen and the printed PDF in capitals
  - 2:30–3:00: how it works (JSON forms, so any form works), limitations, next steps
- **Fallback:** if live recognition is flaky on the day, record demo mode for the middle section and say so.
- An elderly family member speaking makes the strongest video.

## Deck (text-first: the judges read the text)

About 10 slides:
1. Problem
2. Solution
3. Demo flow
4. Who the users are (sourced numbers from PROJECT_CONTEXT §3)
5. Why voice is essential
6. How it works
7. **What it depends on**, with fallbacks (§13)
8. Privacy and limitations
9. Launch plan
10. Built with Wispr Flow

Claude drafts the text during M4; the owner edits and exports to PDF. Check that the PDF text is selectable, not
images of slides.

## Submission checklist (only one submission is allowed)

- [ ] The repo is **public** (open it in an incognito window)
- [ ] A fresh clone runs with `docker compose up` and shows the main screen
- [ ] The YouTube video is **unlisted, not private** (open it in incognito), ≤ 3:00
- [ ] The deck PDF covers problem/solution, users, dependencies and launch plan
- [ ] The README has run steps, demo mode, limitations, the Wispr Flow line and the video link
- [ ] Optional: the live link works over HTTPS
