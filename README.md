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

### Microphone notes

- Chrome asks for microphone permission the first time. Click **Allow**.
- Open the app at `http://localhost:8080`, **not** a LAN IP such as `http://192.168.x.x:8080`. Browsers only allow the
  microphone on `localhost` or HTTPS.
- Speech recognition only works in **Google Chrome** and **Microsoft Edge**. Brave, Opera, Vivaldi and plain Chromium
  builds have the API but fail with a `network` error. Firefox and Safari aren't supported.
- Chrome sends the audio to Google's speech service, so you need an internet connection.

## Status

| Milestone | State |
|---|---|
| M1: scaffold, Docker, tests, speech lab | ✅ done |
| M2: speech wrapper, number parsing, validators, voice commands | next |
| M3: cash withdrawal slip end to end (voice, buttons, typed input, review, print) | planned |
| M4: demo mode, FD form, browser banner and error handling | planned |
| M5: elderly-friendly UI polish, fresh-clone Docker test | planned |

Progress details are in [docs/PROGRESS.md](docs/PROGRESS.md).

## Speech lab

`http://localhost:8080/lab.html` is a developer page that records how your browser's speech recognition really
behaves: every alternative it returns, event timings, error codes, the voices it has, and whether on-device Hindi
recognition is available. We use it to build the number and command word lists from real transcripts. The test
script is in [docs/TEST_NOTES.md](docs/TEST_NOTES.md).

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
- **Speech**: the browser's Web Speech API (`SpeechRecognition` and `speechSynthesis`). It never listens while it is
  speaking, so it can't hear itself.
- **Hindi → English capitals**: `src/lib/translit.js` turns recognised Devanagari into the usual Indian English
  spelling (रमेश कुमार → RAMESH KUMAR). Names have no single correct spelling, so the result is always shown large,
  read back, and editable, and staff check it against the passbook.
- **Printing**: HTML and CSS with `window.print()`. "Save as PDF" in the print dialog gives a PDF.
- **Fonts**: Noto Sans Devanagari is bundled, so Hindi renders even on machines without a Hindi font.

## Privacy

Bol-Form never asks for Aadhaar, PAN, PIN or OTP. Account numbers are typed on an on-screen keypad, not spoken.
Nothing is stored: the form is cleared after printing. The forms are branded "Demo Bank" and use mock data only.

## Limitations

- Speech recognition depends on Chrome or Edge and an internet connection.
- Recognition of elderly and rural Hindi speech is not proven. That's why every answer is read back, every field can
  be corrected by voice or typing, and staff can take over.
- Name spellings vary (VERMA/VARMA). Staff should check names before the form is signed.

## Built hands-free with Wispr Flow

The prompts for this project were dictated with [Wispr Flow](https://wisprflow.ai).

## Credits

Bundled font: Noto Sans Devanagari, SIL Open Font License 1.1 (via `@fontsource/noto-sans-devanagari`).
