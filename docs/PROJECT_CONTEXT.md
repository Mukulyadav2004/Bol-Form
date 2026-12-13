# Bol-Form: voice-first paper-form assistant — project context

> Single source of truth for this repo. Written 27 Nov 2026 after research and hands-on tests.
> Read this fully before writing code. If something here conflicts with the hackathon dashboard, the dashboard wins.

---

## 1. Hackathon facts (Scaler HackOS × Wispr Flow — Round 2)

| Item | Value |
|---|---|
| Round 2 window | 27–30 Nov 2026 |
| Deadline | **30 Nov, 11:59 pm IST**, as shown on the participant dashboard. A public press release said 29 Nov, so **aim to submit on 29 Nov night** and use the 30th only as buffer. |
| Submissions | **Only one submission allowed.** |
| Brief | "The main task in your product is done by speaking. Think of something people in India do today by typing, tapping or filling forms, and make it work by voice." Extending the Round 1 idea is allowed. |
| Our theme | **Everyday access for all**, which the organisers describe as "hands-free apps for older users" and "independence for elders and people with disabilities". The Civic theme ("public services for people who can't fill a form") also fits, and we can mention it in the deck. |
| Shortlist | Announced 2 Dec. Shortlisted teams build the full version at an in-person finale. |

### Required deliverables
1. **Public GitHub repo.**
   - It must include `docker-compose.yml`; judges run `docker compose up`.
   - **It must start and show the main screen with NO secret keys.** A feature that needs a key shows "key not set".
   - It must have about **300+ lines of our own code written during the hackathon**. A template with small changes fails.
   - If it doesn't start, we're out. Test it from a fresh clone on another machine.
2. **YouTube demo**, public or unlisted, **3 minutes or less**, showing the product working.
3. **Pitch deck PDF.** **They read the text, not the images**, so every key point must be written as text. It must cover:
   1. The problem and the solution
   2. Who the users are and how many there could be
   3. **What it depends on**: the voice tools, AI models and services we use, and what happens if they become costly or stop working
   4. The launch plan
4. **Live link** (optional, small bonus). Host on Vercel or Netlify, which give HTTPS. The microphone needs HTTPS.

Judging criteria for Round 2 are not public. Optimise for three things: voice is essential, it starts with `docker compose up`, and it has real impact. Dictate the prompts with **Wispr Flow** and say so in the README and deck. It costs nothing and it's the sponsor's product.

---

## 2. The product

**One line:** an elderly or low-literacy person at a bank branch fills a paper form only by speaking in Hindi or English. The app asks one question at a time, reads every answer back, and prints the completed form in **English BLOCK CAPITALS**. The user signs it and submits it at the counter.

**Framing (important for the pitch):** this is a **"speak any paper form" engine**. Each form is a JSON schema. We demo **two contrasting forms** to prove the engine works for any form:
1. **Cash withdrawal slip.** Short and very frequent (pensioners use it monthly). It shows the amount in figures **and in words** ("RUPEES FIVE THOUSAND ONLY"), which voice does well.
2. **Fixed / term deposit opening form.** Longer, and it shows the depth of the flow: name, DOB, address, nominee and so on.

The forms are modelled on real bank forms but **branded "Demo Bank"**: no real bank logos, mock data only.

**Why voice is essential:** these users understand and speak perfectly well, but they can't read or write the form. Typing or tapping doesn't help them; speaking is the only way they can do this alone.

---

## 3. Verified facts for the pitch (with sources)

- India's 60+ population: **100 million (2011) rising to about 230 million by 2036**, about 15% of the population. (PIB, "Elderly in India", 28 Oct 2025, citing the Technical Group on Population Projections, July 2020.)
- **More than 55% of India's elderly are illiterate.** (NITI Aayog, *Senior Care Reforms in India*, Feb 2024.)
- Only about **2 in 5 people aged 60+ can use the internet** on any device. Smartphone access falls to 42% at age 70+. (Analysis of the NSS telecom survey, Ideas for India.)
- RBI has recorded that banks sometimes "discourage or turn away senior citizens and differently abled persons". RBI's 2025-26 Master Directions require dedicated counters, **doorstep banking for customers over 70**, talking ATMs and magnifiers. **None of these require help with filling in forms. That is our gap.** Pitch line: *"the branch-counter equivalent of the talking ATM."*
- SBI's current Common Deposit Account Opening Form (dated Oct 2026) says **"Please fill up in BLOCK letters only."** Paper forms are still in use.
- Competition: NPCI **Hello! UPI** (voice payments in Hindi and English, built with Bhashini/AI4Bharat), NPCI's PAi chatbot and IRCTC AskDISHA. They cover **payments and FAQs**. We found **no voice tool that fills a paper form** and hands over a printed form ready to sign.
- **Do NOT put unsourced statistics in the deck** (pensioner counts, share of elderly visiting branches, survey percentages). We could not verify them.

---

## 4. Verified technical constraints (DESIGN AROUND THESE)

| # | Constraint | Status | What we do |
|---|---|---|---|
| T1 | Web Speech API (`SpeechRecognition`) works in **Chrome and Edge** only. Brave, Opera and Vivaldi expose the API but fail immediately with a `network` error. Firefox only gained it in v160 (on-device, desktop) and we haven't verified Hindi there. Safari isn't reliable. | Verified | Show a "Please use Chrome or Edge" banner. Handle `onerror` `network`, `not-allowed`, `no-speech` and `audio-capture` with clear Hindi and English messages. |
| T2 | By default Chrome sends audio to Google's servers (internet needed, no SLA). Chrome 139+ has an on-device mode (`processLocally`, `SpeechRecognition.available()`, `.install()`), and **hi-IN is on the on-device list; en-IN is not.** | Verified | Default: cloud. **Stretch goal:** an on-device toggle for hi-IN. State this dependency in the deck. |
| T3 | **`confidence` is unreliable.** It is often exactly 0 on Android Chrome, and other browsers always return 1. | Verified | **Don't use confidence for decisions.** Rely on validators, number normalisation and the mandatory read-back. |
| T4 | `continuous: true` is unstable, especially on Android. | Verified | `continuous = false`, `interimResults = true` (for the live transcript only), `maxAlternatives = 3`. One short session per question; restart for each new question. |
| T5 | If recognition runs while the app is speaking, it **hears its own voice**. | Verified | **Strict half-duplex.** Speak, wait for `onend`, wait about 300 ms, then start listening. Never run both together. |
| T6 | Chrome TTS bug: long utterances (over about 15 s or 38 words) stop silently and `onend` never fires. Synthesis can stay stuck until `speechSynthesis.cancel()`. | Verified (Chromium 41346274) | One short sentence per utterance, queued. Add a **watchdog timeout** (length-based, max about 12 s) that calls `cancel()` and moves on. |
| T7 | `speechSynthesis.getVoices()` is empty at first. Voices load asynchronously (`voiceschanged`). `speak()` needs a user gesture. | Verified | Wait for `voiceschanged`. Pick a voice where `lang` starts with `hi`, falling back to `en-IN` and then any voice. **The first screen has a big "शुरू करें / Start" button** (the user gesture). |
| T8 | On Android, a `MediaRecorder` or `AudioContext` running alongside recognition can block the mic. | Verified (developer reports) | **No live mic-level meter while recognising.** Show a pulsing mic icon instead. |
| T9 | **pdf-lib and jsPDF cannot render Hindi correctly** (no complex-script shaping, so matras and conjuncts break). | Verified (pdf-lib #1409 and others) | **No pdf-lib.** Build the printable form as **HTML/CSS** and call `window.print()`. The browser shapes text correctly and "Save as PDF" gives a correct PDF. |
| T10 | Bank forms require **English BLOCK letters** (SBI deposit form). | Verified | Convert spoken Hindi to English capitals (see §5). The form shows only capitals. Hindi appears only in the on-screen UI. |
| T11 | The mic needs a secure context. `http://localhost` counts as secure; a LAN IP over http doesn't. | Standard browser rule | Docker serves on `localhost:8080`. The README says to open `http://localhost:8080` in Chrome. The live link is HTTPS. |
| T12 | Judges may not have a mic, or may test headless. | Likely | **Typed fallback on every question** (large input box) and a **Demo mode** that replays scripted answers through the same state machine. |
| T13 | Bhashini and Sarvam need keys and registration. Bhashini approval may take days; Sarvam is paid (₹30/hour STT). | Verified | **Not in the MVP.** Mention them in the deck as fallbacks. If we add a stub, it shows "key not set". |
| T14 | Recognition accuracy for elderly or rural Hindi speech is unproven. Best open models still get about 27% word error rate on rural phone speech (Vistaar/GramVaani). | Weak evidence, expect errors | Closed questions where possible, read-back for every field, digit-by-digit confirmation, "please say it slowly" on retry, and hand-off to staff after repeated failures. |
| T15 | Speaking personal data aloud in a public branch is a privacy risk. | Real | **Never ask for Aadhaar, PAN, PIN or OTP.** Enter the **account number on a large on-screen keypad**, not by voice. A consent screen says "nothing is stored". The deck recommends a handset or headset kiosk. Mock data only. |

---

## 5. Hindi to English BLOCK CAPITALS (tested on 27 Nov)

**Question:** can spoken Hindi be turned into English capitals for the form? **Yes, with human confirmation.**

- Chrome hi-IN returns **Devanagari** (for example "रमेश कुमार"). Sometimes English words come back in Latin script and digits as digits; that must pass through unchanged.
- Off-the-shelf transliteration (`@indic-transliteration/sanscript`) gives **RAMESHA KUMAARA**, which is unusable. It doesn't delete Hindi's silent final "a" (schwa) and outputs scholarly spellings.
- We wrote `src/lib/translit.js`: rule-based mapping, schwa deletion, nasal handling, w-after-consonant, and an exceptions dictionary.
  - **Results:** 42/44 on the tuning set. **30/40 (75%) exact on a held-out set before the exceptions were added.** Nearly all misses were *valid alternative spellings* (VARMA/VERMA, PANDE/PANDEY, JAYPUR/JAIPUR) or English loanwords (स्टेशन → STESHAN). Those have since been added to the dictionary.
  - `src/lib/translit.test.js` holds 36 verified cases, all passing. Since M1 it also has 11 punctuation cases and 12 place-name cases (59 in total). Punctuation attached to a word used to break schwa deletion: "कुमार।" → KUMARA.
- **Limitation we accept and design for:** Indian names have no single correct spelling, and **a user who can't read can confirm only how a name sounds, not how it's spelled.** So:
  1. Read the answer back from the **Hindi recognised text** to confirm *what was heard*.
  2. Show the **English capitals in large letters** on screen.
  3. On the review screen, a helper or bank staff checks the spelling against the passbook or Aadhaar. **Every field can be edited** by voice ("नाम बदलो") or by typing.
  4. Present this in the deck as *human-in-the-loop*, not a defect.
- **Day-1 experiment:** for name and address fields, also try recognising with `lang = 'en-IN'`. Chrome may return Indian names directly in Latin script. If that works better in tests, use en-IN for those fields and keep translit as the fallback.

---

## 6. Voice flow (state machine)

States: `IDLE → LANGUAGE → CONSENT → CHOOSE_FORM → [ASK → LISTEN → CONFIRM]* → REVIEW → PRINT → DONE`. Global commands work in any listening state. (LANGUAGE now comes before CONSENT, so consent is asked in the chosen language: decision C, 27 Nov. All decisions are listed in `docs/PROGRESS.md`.)

1. **IDLE.** Big button: "नमस्ते! शुरू करने के लिए दबाइए / Tap to start". The tap unlocks audio.
2. **LANGUAGE.** "हिंदी या English?" Prompts switch language; answers are accepted in either language.
3. **CONSENT.** It says, and shows on screen: "आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है, कुछ भी सेव नहीं होगा। आगे बढ़ें?" User answers हाँ or नहीं.
4. **CHOOSE_FORM.** "कौनसा फ़ॉर्म? पैसे निकालने की पर्ची, या एफ़डी फ़ॉर्म?" Accepts "निकालना / withdrawal / पर्ची" or "FD / fixed deposit / जमा". Big buttons appear as well.
5. **For each field:**
   - **ASK.** Highlight the field on the form preview and speak one short question.
   - **LISTEN.** Up to about 8 s, with a live transcript.
   - **Normalise and validate.**
   - **CONFIRM.** Read back, for example "आपने कहा: रमेश कुमार। सही है?" Numbers are read **digit by digit** ("नौ, आठ, सात…"). Amounts are read in words ("पाँच हज़ार रुपये"). Dates are read as "15 मार्च 1958".
     - हाँ / yes / सही / ठीक है → save and go to the next field
     - नहीं / no / गलत → ask again
6. **Global commands:**
   - वापस / back → previous field
   - दोबारा / repeat → repeat the question
   - छोड़ो / skip → only for optional fields
   - मदद / help → explain the field with an example
   - रुको / stop → pause
   - "<field> बदलो" → jump to that field
7. **REVIEW.** Show the filled form in capitals. Read a short summary. The user can say "मोबाइल नंबर बदलो" or tap a field to edit it. Show the banner "Ask staff to check spelling of names".
8. **PRINT.** "प्रिंट करो" calls `window.print()` with print CSS. The app says: "फ़ॉर्म तैयार है। कृपया साइन करके काउंटर पर जमा करें।"
9. **DONE.** Clear all data and return to IDLE after printing, or after 2 minutes of inactivity.

### When things go wrong
| Situation | Behaviour |
|---|---|
| `no-speech` / silence | "आवाज़ नहीं आई, कृपया बोलिए" and listen again. After 2 tries, show the typed input box. |
| Garbage or invalid value | Explain why, for example "मोबाइल नंबर में 10 अंक होने चाहिए, आपने 9 बोले।" Then ask again. |
| Same field fails 3 times | "कृपया स्टाफ़ की मदद लें". The field is highlighted, and typing or keypad input is enabled for that field. |
| Mixed Hindi and English (Hinglish) | Accept it. The normaliser handles both scripts and number words in both languages. |
| Accent or mishearing | Never reject pronunciation. Use the read-back, then retry. When asking again, offer alternatives 2 and 3 from `maxAlternatives` ("क्या आपने ___ कहा?"). |
| `network` error | "इंटरनेट या ब्राउज़र की समस्या — Chrome/Edge इस्तेमाल करें" and offer the typed fallback. |
| `not-allowed` | Explain how to allow the microphone, and offer the typed fallback. |
| TTS stuck | The watchdog calls `cancel()` and the flow continues; the text stays on screen. |

---

## 7. Forms (JSON schema driven)

Each form is a JSON file in `src/forms/`. Each field has:
- `id`
- `label_en`, `label_hi`
- `question_en`, `question_hi`
- `help_hi` (an example answer)
- `type`: `name | text | address | date | mobile | pin | amount | number | choice | keypad`
- `required`
- `validator`
- `choices` (with spoken synonyms)
- `transliterate` (true means output in English capitals)
- `printPosition` (grid area or box count on the printed layout)

**Adding a form means adding a JSON file plus its print layout. No engine changes.**

**Form 1: Cash withdrawal slip**
1. Account holder name (name)
2. Account number (**keypad**, not voice)
3. Amount in figures (amount)
4. Amount in words (**auto-generated**, Indian system: "RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY")
5. Date (auto: today)
6. Mobile (optional)

**Form 2: Term / fixed deposit opening**
1. Full name
2. Date of birth (age 18+)
3. Gender (choice: पुरुष/male, महिला/female, अन्य/other)
4. Mobile
5. Address
6. City or district
7. PIN code
8. Savings account number (keypad)
9. Deposit amount (minimum ₹1,000 in the demo)
10. Period (choice or number of months: 12/24/36/60)
11. Nominee name
12. Nominee relation (choice: पत्नी/wife, पति/husband, बेटा/son, बेटी/daughter, other)

### Validators
| Field | Rule |
|---|---|
| Mobile | `^[6-9]\d{9}$` |
| PIN | `^[1-9]\d{5}$` |
| DOB | valid date, age 18–110 |
| Amount | integer from 1 to 99,99,999 |
| Name | 2–60 letters after transliteration |

### Normaliser (`src/lib/numbers.js`) — must be unit-tested
- Hindi digits (०-९) → ASCII.
- **Hindi number words 0–99.** They're irregular, so use a full lookup table: एक, दो … निन्यानवे, including variants such as "पचास/पच्चास" and "अट्ठावन/अठावन".
- Scale words: सौ = 100, हज़ार/हजार = 1,000, लाख = 1,00,000, करोड़ = 1,00,00,000.
  - Example: "पाँच हज़ार" → 5000; "एक लाख पचास हज़ार" → 150000; "उन्नीस सौ अट्ठावन" → 1958.
- English number words, including "double / triple / डबल / ट्रिपल" for phone numbers ("double nine" → 99).
- Mixed digits and words ("98 76 5 डबल 4…"). Strip spaces and fillers ("जी", "मेरा नंबर है").
- Hindi and English month names for dates. If the date isn't understood once, fall back to asking day, month and year separately.
- `amountToWordsEN(12500)` → "RUPEES TWELVE THOUSAND FIVE HUNDRED ONLY" (Indian lakh/crore system).
- Yes/no lexicon:
  - yes: हाँ, हां, हा, जी, जी हाँ, सही, ठीक है, yes, haan, ha, correct
  - no: नहीं, ना, गलत, no, nahi

---

## 8. UI rules (elderly users)
- Base font of 24px or more, with the question in 32px or more. Buttons at least 80px tall. High contrast. One task per screen.
- Layout: **form preview on the left** with the current field highlighted in yellow; **question panel on the right**, showing the Hindi and English question, the live transcript and the big English-capitals result.
- Progress shown as "4 / 12".
- State indicators: a pulsing red mic while listening, a speaker icon while speaking, and the text "सुन रहा हूँ… / बोल रहा हूँ…".
- Every voice action also has a big button (हाँ, नहीं, दोबारा, वापस) as a backup.
- TTS rate about 0.9. One sentence per prompt.
- Print view: real form look, with boxes for block letters and a signature box left empty. "Demo Bank" header. No real bank logos.

---

## 9. Tech stack and repo
- **React + Vite** (JavaScript), no backend, and **no API keys anywhere**. *(Owner decision 13 Dec, branch feat/llm-interpret only: an optional `/api/llm` serverless function with a server-side Gemini key; the app must still run rules-only without it. See PROGRESS.md.)*
- `src/lib/speech.js`: a wrapper around `SpeechRecognition`/`webkitSpeechRecognition` and `speechSynthesis`, with half-duplex control, watchdogs and error mapping.
- `src/lib/translit.js` (already written and tested), `src/lib/numbers.js`, `src/lib/validators.js`, `src/lib/commands.js`.
- `src/engine/flow.js`: a hand-written state machine (reducer), with the same interface for real voice, typed input and demo mode.
- `src/forms/*.json`, `src/components/*`, `src/print/*` (print layouts plus `@media print` CSS).
- **Tests:** Vitest for translit, numbers, validators and the flow reducer.
- **Docker:** multi-stage `Dockerfile` (node:22-alpine build, then nginx:stable-alpine; Node 20 reached end of life in April 2026, decision F) and `docker-compose.yml` mapping **8080:80**. Includes an nginx SPA fallback.
- **README:**
  - one command to run
  - "open http://localhost:8080 in Chrome or Edge"
  - the mic permission note
  - Demo mode
  - limitations
  - a "Built hands-free with Wispr Flow" line
- **Stretch goals (only after the MVP works):**
  - on-device hi-IN toggle (`processLocally`)
  - asking "क्या आपने ___ कहा?" with alternatives 2 and 3 on retry (core already picks the first alternative that passes the validator, decision B)
  - (moved to core, decision A: each field can set its own recognition language; names switch to en-IN if the day-1 test favours it)
  - a third form (hospital OPD registration) to show breadth
  - pre-recorded prompt audio

---

## 10. Out of scope (don't build)
Login, a backend, a database, real bank integration, OCR of scanned forms, Aadhaar/PAN/OTP, payments, analytics, multiple Indian languages beyond Hindi and English, and a mobile app.

---

## 11. Schedule
| Day | Goal |
|---|---|
| **27 Nov** | Scaffold the repo, Docker and README. Speech wrapper. **Test Chrome hi-IN with 5–10 real voices** (names, numbers, dates, Hinglish) and record the findings in `docs/TEST_NOTES.md`. Flow engine for the withdrawal slip. |
| **28 Nov** | FD form, normaliser, validators, error handling, review screen, print layout, typed fallback, demo mode, tests. |
| **29 Nov** | Polish the UI. Fresh-clone Docker test on another machine. Deploy to Vercel or Netlify. Record the demo video. Write the deck. **Submit tonight.** |
| **30 Nov** | Buffer only. |

## 12. Demo video plan (3 minutes or less)
| Time | Content |
|---|---|
| 0:00–0:20 | The problem: an elderly person who can't read the form. |
| 0:20–1:50 | A full withdrawal slip filled in Hindi by voice, including **one misheard answer being corrected** and **one invalid mobile number being rejected with an explanation**. |
| 1:50–2:30 | The FD form, briefly, then the review screen and the printed PDF in capitals. |
| 2:30–3:00 | How it works (JSON forms; works for any form), limitations, and what's next. |

## 13. Deck: "What it depends on" (required)
- **Chrome/Edge Web Speech API.** Free, no key. Recognition runs on Google's or Microsoft's cloud, with no SLA.
- **If it becomes costly or stops working:**
  1. Chrome's **on-device hi-IN** recognition (offline, private)
  2. **Bhashini**, the Government of India's free Indian-language speech service (needs registration)
  3. A self-hosted open model such as **IndicConformer or IndicWhisper**
  4. A paid service such as **Sarvam AI** (about ₹30/hour of audio)
- **The engine doesn't change**, because speech sits behind one wrapper.
- Browser TTS is free and built in. The fallback is pre-recorded prompts.

## 14. Sources
- HackOS Wispr: https://hackos.scaler.com/wispr/
- MDN SpeechRecognition: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
- On-device speech recognition explainer: https://github.com/WebAudio/web-speech-api/blob/main/explainers/on-device-speech-recognition.md
- Firefox 160 release notes: https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/160
- Brave recognition failure: https://github.com/brave/brave-browser/issues/2802
- MDN confidence: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognitionAlternative/confidence
- pdf-lib Hindi issue: https://github.com/Hopding/pdf-lib/issues/1409
- SBI Common Deposit Account Opening Form: https://sbi.bank.in/documents/16012/38550822/07102026_Common+Deposit+Account+Opening+Form_+English.pdf
- PIB "Elderly in India" (Oct 2025): https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/oct/doc20251028678601.pdf
- NITI Aayog Senior Care Reforms (Feb 2024): https://www.niti.gov.in/sites/default/files/2024-02/Senior%20Care%20Reforms%20in%20India%20FINAL%20FOR%20WEBSITE_compressed.pdf
- RBI Master Directions 2025-26: https://rbidocs.rbi.org.in/rdocs/notification/PDFs/170MD.PDF
- RBI senior citizens circular: https://rbidocs.rbi.org.in/rdocs/notification/PDFs/NOTI89F9DD47A9F3FA440E94C254135F95E728.PDF
- Hello! UPI: https://www.business-standard.com/finance/personal-finance/talk-don-t-type-there-s-a-new-voice-payment-feature-for-upi-transactions-124083000584_1.html
- Bhashini onboarding: https://bhashini.gitbook.io/bhashini-apis/pre-requisites-and-onboarding
- Vistaar ASR benchmark: https://github.com/AI4Bharat/vistaar
