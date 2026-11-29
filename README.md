# Bol-Form · बोल-फ़ॉर्म

**Fill a paper bank form by speaking.** Bol-Form helps elderly and low-literacy people at a bank branch fill in a
form in Hindi or English, one spoken question at a time. It reads every answer back, then prints the finished form in
**English BLOCK CAPITALS**, ready to sign and hand in at the counter.

Built for Scaler HackOS × Wispr Flow, Round 2 (theme: everyday access for all).

## Run it

```bash
docker compose up
```

Then open **http://localhost:8080** in **Google Chrome** or **Microsoft Edge**.

- No API keys, no sign-up, no backend. Everything runs in the browser.
- The first `docker compose up` builds the image, which takes about a minute. After you change the code, run
  `docker compose up --build`.
- Stop it with `Ctrl+C`, then `docker compose down`.

### Live demo

**Live link: TODO(owner): paste the Vercel URL here after deploying.**

The app is a static site with no backend, so it can be hosted as is. `vercel.json` is included: on vercel.com,
import the GitHub repo and deploy with the defaults (it runs `npm ci` and `npm run build` and serves `dist/`, with a
rewrite so every path opens the app; `/lab.html` is still served as itself). Or from a terminal: `npx vercel --prod`.
The live link is HTTPS, so the microphone works there too. Open it in Chrome or Edge.

### No microphone? Watch a demo

The start screen has two demo buttons: **Withdrawal slip demo** and **FD form demo**. A demo plays scripted answers
through the real app: the questions are spoken, each answer appears in the live transcript, and it goes through the
same parsing, validation, read-back, review and print as a spoken one. Only the microphone is skipped. A purple
banner says the answers are scripted, captions the interesting moments, and has a **Stop demo** button.

The withdrawal demo includes the two things worth seeing: a misheard name ("वर्मा" for "शर्मा") caught by the
read-back, and a nine-digit mobile number rejected with the reason. The FD demo shows a ₹500 deposit rejected (the
minimum is ₹1,000). When the demo reaches "print", Chrome's print dialog opens; choose **Save as PDF** to keep the
form.

### Microphone and voice notes

- Chrome asks for microphone permission the first time. Click **Allow**. If you clicked Block, the app shows how
  to undo it (the icon at the left of the address bar → Microphone → Allow), and you can type or tap meanwhile.
- Open the app at `http://localhost:8080`, **not** a LAN IP such as `http://192.168.x.x:8080`. Browsers only allow the
  microphone on `localhost` or HTTPS; the app shows a banner if you get this wrong.
- Speech recognition only works in **Google Chrome** and **Microsoft Edge**. Brave, Opera, Vivaldi and plain Chromium
  builds have the API but fail with a `network` error, and Firefox and Safari aren't supported. The app shows a
  banner in those browsers; typing and the buttons still work there.
- Chrome sends the audio to Google's speech service, so you need an internet connection.
- **Hindi voice.** The app speaks Hindi only with a Hindi voice. It prefers one installed on the computer (Lekha on
  a Mac, Kalpana or Hemant on Windows), then Chrome's online "Google हिन्दी". A voice that doesn't actually play
  (never starts, or "finishes" instantly) is dropped and the sentence is said again with the next one. If no Hindi
  voice plays, a red banner says so and the questions stay on screen. On a Mac: System Settings → Accessibility →
  Spoken Content → System Voice → Manage Voices → Hindi → Lekha, then reload the page.
- **🔊 Test voice** on the start screen says one sentence and shows which voice spoke it, or why nothing played.
- **🎤 Mic test** on the start screen shows a live level bar: at a normal speaking voice the green bar should reach
  the halfway line. If it doesn't, raise the input volume (Mac: System Settings → Sound → Input). Wait for
  "🎤 अब बोलिए" before answering; you can speak quietly and pause, as the app waits 1.8 s after your last word.
- Add **`?debug=1`** to the address (http://localhost:8080/?debug=1) to see which voice speaks each sentence and
  which voices were dropped, and the timeline of each listen (audiostart, speechstart, results, end, with ms), which
  is also logged to the console.

## What it does

- **Two forms:** a cash withdrawal slip (4 questions) and a fixed deposit opening form (14 short questions: date of
  birth, gender, the address in parts, PIN code, deposit amount, period, nominee and more).
- **Addresses the way people say them:** "गली हमारी गली नहीं है, हमारा गांव बलेवा में है, साथ में हमारे घर नंबर 414 है"
  becomes HOUSE NO 414, no gali, VILLAGE BALEVA. One answer can fill several parts (house number, gali/mohalla/ward,
  village/town/city, district, PIN) in any order; those questions are then skipped. Filler words are dropped, and
  spoken numbers become digits. Rule-based (`src/lib/address.js`), no API.
- **One question at a time**, spoken and shown in large Hindi and English text, with the form preview beside it.
- **Every answer is read back** ("आपने कहा: रमेश कुमार शर्मा। सही है?") and shown in capitals. "नहीं" asks again. Numbers
  are read back digit by digit, amounts in words.
- **Answers by meaning, not exact words:** "आगे बढ़े और हाँ", "हां जी" and "ok चलो" are all yes. "पहला वाला" or "fd करना
  है" picks a form. "डेढ़ लाख" is ₹1,50,000.
- **Errors are explained:** "मोबाइल नंबर में दस अंक होने चाहिए, आपने नौ बोले।" After three failed tries it hands over to
  staff and typing.
- **Voice commands:** वापस (back), दोबारा (repeat), मदद (help), छोड़ो (skip), रुको (pause), "<field> बदलो" (change a field).
- **Every step also works without voice:** big buttons (हाँ / नहीं, the form, gender and other options) and a typed box.
  The account number is entered on an on-screen keypad and never spoken.
- **Review and print:** the whole form on one screen, any field tappable to change, then a printed A4 form in
  BLOCK CAPITALS with boxes and tick boxes, like a real bank form. Everything is cleared after printing.

## Status

| Milestone | State |
|---|---|
| M1: scaffold, Docker, tests, speech lab | ✅ done |
| M2: speech wrapper, number parsing, validators, voice commands | ✅ done |
| M3: cash withdrawal slip end to end (voice, buttons, typed input, review, print) | ✅ done |
| M4: demo mode, FD form, browser banner and error messages | ✅ done |
| M5: elderly-friendly UI polish, fresh-clone Docker test | next |

Progress details are in [docs/PROGRESS.md](docs/PROGRESS.md).

## Speech lab

`http://localhost:8080/lab.html` is a developer page that records how your browser's speech recognition really
behaves: every alternative it returns, event timings, error codes, the voices it has (and which ones the app would
use), and whether on-device Hindi recognition is available. We use it to build the number and command word lists
from real transcripts. The test script is in [docs/TEST_NOTES.md](docs/TEST_NOTES.md).

## Development

Needs Node.js 22.12 or newer.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests (Vitest)
npm run build   # production build into dist/
```

## How it's built

- **React + Vite**, plain JavaScript. A static site served by nginx in Docker.
- **Forms are JSON.** Each form is one file in `src/forms/` (questions, validation, print layout). Adding a form
  means adding a JSON file; the engine doesn't change. The FD form was added this way.
- **One flow engine** (`src/engine/flow.js`): a pure reducer. Voice, typing, buttons and demo mode all send it the
  same actions, so they can't behave differently.
- **Speech**: the browser's Web Speech API (`SpeechRecognition` and `speechSynthesis`). It never listens while it is
  speaking, so it can't hear itself. Each sentence gets a voice for its own language, and punctuation is never sent
  to the voice.
- **Hindi → English capitals**: `src/lib/translit.js` turns recognised Devanagari into the usual Indian English
  spelling (रमेश कुमार → RAMESH KUMAR). Names have no single correct spelling, so the result is always shown large,
  read back, and editable, and staff check it against the passbook.
- **Printing**: HTML and CSS with `window.print()`. "Save as PDF" in the print dialog gives a PDF.
- **Fonts**: Noto Sans Devanagari is bundled, so Hindi renders even on machines without a Hindi font.
- **Tests**: about 680 unit tests (Vitest) for the parsers, validators, matcher, address extractor, speech wrapper
  (including voices that don't play), flow engine, print layout and both demo scripts. A test fails if any
  Devanagari could ever reach the printed form.

## Privacy

Bol-Form never asks for Aadhaar, PAN, a bank PIN or an OTP (the FD form asks for the postal PIN code, and says so).
Account numbers are typed on an on-screen keypad, not spoken. Nothing is stored: the form is cleared after printing,
or after two minutes without activity. The forms are branded "Demo Bank" and use mock data only.

## Limitations

- Speech recognition depends on Chrome or Edge and an internet connection.
- Recognition of elderly and rural Hindi speech is not proven. That's why every answer is read back, every field can
  be corrected by voice or typing, and staff can take over.
- Name spellings vary (VERMA/VARMA). Staff should check names before the form is signed.
- Address parts are found by rules (keywords, fillers, word order). An unusual way of saying it can put a name in
  the wrong part; every part is read back, shown on screen and editable, and they all print on one address line.

## Built hands-free with Wispr Flow

The prompts for this project were dictated with [Wispr Flow](https://wisprflow.ai).

## Credits

Bundled font: Noto Sans Devanagari, SIL Open Font License 1.1 (via `@fontsource/noto-sans-devanagari`).
