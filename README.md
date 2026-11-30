# Bol-Form · बोल-फ़ॉर्म

**Fill a paper bank form by speaking.** For elderly and low-literacy people at a bank branch: the app asks one
question at a time in Hindi or English, reads every answer back, and prints the form in **English BLOCK CAPITALS**,
ready to sign.

Built for Scaler HackOS × Wispr Flow, Round 2 (everyday access for all).

## Run it

```bash
docker compose up
```

Open **http://localhost:8080** in **Google Chrome** or **Microsoft Edge**.

No API keys, no `.env`, no backend: everything runs in the browser. The first run builds the image (about a minute).

**Live link:** TODO(owner): add the Vercel URL. (`vercel.json` is included.)

## Try it

1. **🎤 माइक टेस्ट / Mic test**: speak normally; the green bar should pass the halfway line.
2. **🔊 आवाज़ टेस्ट / Test voice**: you should hear one Hindi sentence.
3. **Tap to start**, and answer after the red **🎤 अब बोलिए…** appears.

**No microphone?** Press **Withdrawal slip demo** or **FD form demo**. Scripted answers go through the real app: the
misheard name corrected by the read-back, the nine-digit mobile number rejected, a rambling address split into
parts. The demo ends on the filled form; press **Print** → Save as PDF.

## What it does

- Two forms: a cash withdrawal slip and a fixed deposit opening form (Demo Bank, mock data).
- Every answer is read back and shown in capitals; "नहीं" asks again. Errors are explained ("आपने नौ बोले").
- Understands meaning, not exact phrases: "आगे बढ़े और हाँ", "डेढ़ लाख" (₹1,50,000), "गांव बलेवा, घर नंबर 414".
- Every step also works with big buttons or typing; the account number uses an on-screen keypad.
- Prints an A4 form in BLOCK CAPITALS with boxes and tick boxes. Nothing is stored.

## Notes

- Speech recognition works only in Chrome and Edge, needs internet, and needs `localhost` or HTTPS for the mic.
- Hindi speech needs a Hindi voice (Lekha on a Mac, or Chrome's "Google हिन्दी"); without one the questions are shown,
  not spoken.
- `?debug=1` shows which voice speaks and a timeline of each listen.

## How it's built

React + Vite, served by nginx in Docker. Browser Web Speech API for listening and speaking. Each form is a JSON file
in `src/forms/`. One pure flow engine (`src/engine/flow.js`) gets the same actions from voice, typing, buttons and
demo mode. Number, yes/no and address parsing and Hindi → English transliteration are rule-based (`src/lib/`), with
no API calls. Printing is HTML/CSS + `window.print()`. About 700 unit tests (`npm test`).

## Limitations

- Depends on Chrome's or Edge's cloud speech recognition: free and keyless, but with no SLA.
- Recognition of elderly and rural Hindi speech is unproven, so every answer is read back and editable, and staff can
  take over.
- Name spellings vary (VERMA/VARMA); staff should check names before signing.
- Hindi and English only; two forms.

## Prompts dictated hands-free with Wispr Flow

The prompts for this project were dictated hands-free with [Wispr Flow](https://wisprflow.ai).

## Development

```bash
npm install && npm run dev   # Node 22.12+
npm test
```

More detail: [docs/PROGRESS.md](docs/PROGRESS.md). Font: Noto Sans Devanagari (SIL OFL 1.1).
