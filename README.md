# Bol-Form · बोल-फ़ॉर्म

**Fill a paper bank form by speaking.** Bol-Form helps elderly and low-literacy people at a bank branch fill in a
form in Hindi or English, one spoken question at a time. It reads every answer back, then prints the finished form in
**English BLOCK CAPITALS**, ready to sign and hand in at the counter.

Built for Scaler HackOS × Wispr Flow, Round 2 (theme: everyday access for all).

## Run it (one command)

```bash
docker compose up
```

Then open **http://localhost:8080** in **Google Chrome** or **Microsoft Edge**.

No API keys, no sign-up, no backend: everything runs in the browser. The first run builds the image (about a minute).
Stop with `Ctrl+C`, then `docker compose down`. After changing the code: `docker compose up --build`.

### Try it in three steps

1. **🎤 माइक टेस्ट / Mic test** (start screen): speak at a normal voice. The green bar should pass the dashed halfway
   line. If it doesn't, move closer or raise the input volume (Mac: System Settings → Sound → Input).
2. **🔊 आवाज़ टेस्ट / Test voice**: you should hear one Hindi sentence; the result names the voice that spoke it.
3. **शुरू करने के लिए दबाइए / Tap to start**, or press a **demo** button (below). After each question, wait for the red
   **🎤 अब बोलिए…** before answering. You can speak quietly and pause: the app waits 1.8 s after your last word.

## Live demo

**Live link: TODO(owner): paste the Vercel URL here after deploying.**

The app is a static site, so it can be hosted as is. `vercel.json` is included: on vercel.com, import the GitHub repo
and deploy with the defaults (`npm ci`, `npm run build`, serves `dist/`, every path opens the app), or run
`npx vercel --prod`. The live link is HTTPS, so the microphone works there too. Open it in Chrome or Edge.

## No microphone? Watch a demo

The start screen has two buttons: **पर्ची का डेमो / Withdrawal slip demo** and **एफ़डी का डेमो / FD form demo**. A demo
plays scripted answers through the real app. The questions are spoken, each answer appears in the live transcript, and
it goes through the same parsing, validation, read-back and review as a spoken one; only the microphone is skipped. A
purple banner says the answers are scripted, captions the interesting moments, and has **Stop demo**.

- **Withdrawal slip:** a misheard name ("वर्मा" for "शर्मा") is caught by the read-back, and a nine-digit mobile number
  is rejected with the reason ("आपने नौ बोले").
- **FD form:** a long, rambling address ("गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414
  है") becomes HOUSE NO 414, VILLAGE BALEVA; a ₹500 deposit is rejected (the minimum is ₹1,000).

A demo ends on the filled form with a big **🖨️ प्रिंट करें / Print** button: press it and choose **Save as PDF** to see
the printed form. The print dialog never opens by itself in a demo.

## If something doesn't work

- **No sound:** press 🔊 Test voice. The app only speaks Hindi with a Hindi voice: an installed one first (Lekha on a
  Mac, Kalpana or Hemant on Windows), then Chrome's online "Google हिन्दी". A voice that doesn't play is dropped and
  the next one used; if none plays, a red banner says so and the questions stay on screen. To add Lekha on a Mac:
  System Settings → Accessibility → Spoken Content → System Voice → Manage Voices → Hindi → Lekha, then reload.
- **It doesn't hear you:** press 🎤 Mic test (see above). Chrome asks for mic permission the first time: click
  **Allow**. If you blocked it, the app shows how to undo it (the icon left of the address bar → Microphone → Allow).
- **Use `http://localhost:8080`**, not a LAN IP such as `http://192.168.x.x:8080`: browsers only allow the microphone
  on localhost or HTTPS. The app shows a banner if this is wrong.
- **Use Chrome or Edge.** Brave, Opera, Vivaldi and plain Chromium have the speech API but fail with a `network`
  error; Firefox and Safari aren't supported. The app shows a banner, and typing and buttons still work there.
- **Internet:** Chrome sends the audio to Google's speech service.
- **`?debug=1`** (http://localhost:8080/?debug=1) shows which voice speaks each sentence, voices that were dropped,
  and the timeline of each listen (audiostart, speechstart, results, end, in ms), also logged to the console.

## What it does

- **Two forms:** a cash withdrawal slip (4 questions) and a fixed deposit opening form (14 short questions: name, date
  of birth, gender, mobile, the address in parts, PIN code, savings account, amount, period, nominee and relation).
- **One question at a time**, spoken and shown in large Hindi and English text, with the form filling up beside it.
- **Every answer is read back** ("आपने कहा: रमेश कुमार शर्मा। सही है?") and shown in capitals. "नहीं" asks again. Numbers
  are read back digit by digit, amounts in words.
- **Answers by meaning, not exact words:** "आगे बढ़े और हाँ", "हां जी" and "ok चलो" are yes; "पहला वाला" or "fd करना है"
  picks a form; "डेढ़ लाख" is ₹1,50,000; "मेरा भतीजा है" is a nominee relation, printed as BHATIJA.
- **Addresses the way people say them:** house number, gali / mohalla / ward, village / town / city, district and PIN
  in any order, in one answer or several. Filler words are dropped and spoken numbers become digits. Parts already
  given are not asked again; "नहीं है" skips the optional house number or gali.
- **Errors are explained:** "मोबाइल नंबर में दस अंक होने चाहिए, आपने नौ बोले।" After three failed tries it hands over to
  staff and typing.
- **Voice commands:** वापस (back), दोबारा (repeat), मदद (help), छोड़ो (skip), रुको (pause), "<field> बदलो" (change a field).
- **Every step also works without voice:** big buttons (हाँ / नहीं, the form, gender, relation, period) and a typed box.
  The account number is entered on an on-screen keypad and never spoken.
- **Review and print:** the whole form on one screen, any field tappable to change, then an A4 form in BLOCK CAPITALS
  with boxes and tick boxes, like a real bank form. Nothing in Devanagari is ever printed. Everything is cleared after
  printing.

## How it's built

- **React + Vite**, plain JavaScript. A static site, served by nginx in Docker.
- **Forms are JSON.** Each form is one file in `src/forms/` (questions, validation, print layout). Adding a form means
  adding a JSON file; the engine doesn't change. The FD form was added this way.
- **One flow engine** (`src/engine/flow.js`): a pure reducer. Voice, typing, buttons and demo mode all send it the same
  actions, so they can't behave differently.
- **Speech:** the browser's Web Speech API. It never listens while speaking, so it can't hear itself. Interim words
  count if Chrome never finalises them, a silent session restarts quietly within 12 s, and on desktop the answer ends
  1.8 s after the last word. Nothing is dropped for being quiet or short; `confidence` is never used. Only the
  validators and the read-back decide.
- **Hindi → English capitals:** `src/lib/translit.js` turns Devanagari into the usual Indian English spelling
  (रमेश कुमार → RAMESH KUMAR). Rule-based number parsing (`numbers.js`), yes/no and option matching (`commands.js`)
  and address parts (`address.js`): no API, no keys.
- **Printing:** HTML and CSS with `window.print()`. "Save as PDF" in the print dialog gives a PDF.
- **Fonts:** Noto Sans Devanagari is bundled, so Hindi renders even without a Hindi font installed.
- **Tests:** about 690 unit tests (Vitest) for the parsers, validators, matchers, address extractor, speech wrapper,
  flow engine, print layout and both demo scripts.

## Privacy

Bol-Form never asks for Aadhaar, PAN, a bank PIN or an OTP (the FD form asks for the postal PIN code, and says so).
Account numbers are typed on an on-screen keypad, not spoken. Nothing is stored: the form is cleared after printing, or
after two minutes without activity. The forms are branded "Demo Bank" and use mock data only.

## Limitations

- **Chrome or Edge, online.** Recognition is Google's or Microsoft's cloud service behind the browser: free, no key,
  but no SLA, and it needs internet. Other browsers can only type or tap.
- **Elderly and rural Hindi speech is unproven.** Recognition can mishear. That's why every answer is read back,
  every field can be corrected by voice, typing or tapping, and staff can take over.
- **Name spellings vary** (VERMA/VARMA). The capitals are shown large and read back; staff should check names against
  the passbook before the form is signed.
- **Addresses are parsed by rules** (keywords, fillers, word order). An unusual way of saying it can put a name in
  the wrong part; every part is read back, shown and editable, and all parts print on one address line.
- **Voices depend on the computer.** Without a Hindi voice that plays, the questions are shown, not spoken.
- **Hindi and English only**, and two forms. Other languages and forms are more JSON and word lists, not built.
- **Speaking personal details aloud** in a branch is a privacy risk; a handset or headset kiosk would help.

## Prompts dictated hands-free with Wispr Flow

The prompts for this project were dictated hands-free with [Wispr Flow](https://wisprflow.ai).

## Development

Needs Node.js 22.12 or newer.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # unit tests (Vitest)
npm run build   # production build into dist/
```

**Speech lab:** `http://localhost:8080/lab.html` records how your browser's speech recognition really behaves: every
alternative, event timings, error codes and the voices it has (and which the app would use). The test script is in
[docs/TEST_NOTES.md](docs/TEST_NOTES.md).

## Status

| Milestone | State |
|---|---|
| M1: scaffold, Docker, tests, speech lab | ✅ done |
| M2: speech wrapper, number parsing, validators, voice commands | ✅ done |
| M3: cash withdrawal slip end to end (voice, buttons, typed input, review, print) | ✅ done |
| M4: demo mode, FD form, browser banner and error messages | ✅ done |
| M5: fixes from testing, status indicators, elderly UI pass, fresh-clone Docker test | ✅ done |

Progress, decisions and test notes: [docs/PROGRESS.md](docs/PROGRESS.md).

## Credits

Bundled font: Noto Sans Devanagari, SIL Open Font License 1.1 (via `@fontsource/noto-sans-devanagari`).
