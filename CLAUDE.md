# CLAUDE.md

Project: **Bol-Form**, a voice-first paper-form assistant for elderly and low-literacy users in India (HackOS × Wispr Round 2).

**Read `docs/PROJECT_CONTEXT.md` fully before any work.** It holds the verified research, constraints, flow and plan.

## Non-negotiable rules
1. `docker compose up` must start the app at http://localhost:8080 with **zero API keys and no backend**. Never add a feature that blocks startup without a key.
2. Speech uses the browser Web Speech API only (Chrome/Edge). **Strict half-duplex:** never listen while speaking. `continuous=false` on mobile; on desktop `continuous=true` with our own end 1.8 s after the last words (owner decision, 29 Nov: quiet speakers were cut off). **Never use `confidence` for decisions**, and never drop an answer for being quiet or short: only validators and the read-back decide.
3. TTS: one short sentence per utterance, wait for `voiceschanged`, start only after a user tap, and a watchdog that calls `speechSynthesis.cancel()`.
4. Printed form = **English BLOCK CAPITALS only**, via `src/lib/translit.js` (already written and tested; extend the EXCEPTIONS dictionary rather than rewriting it). Print with HTML/CSS + `window.print()`. **No pdf-lib or jsPDF.**
5. Never ask for an Aadhaar number, a bank PIN or an OTP. Account numbers, customer IDs and the PAN (Re-KYC, owner decision 7 Dec) use the on-screen keypad and are never spoken; an ID document is asked by type only (Aadhaar, Voter ID…), never its number. Mock data only. "Demo Bank" branding, no real bank names or logos.
6. Every voice step also has a big button and a typed fallback. There is a Demo mode that replays scripted answers through the same flow engine.
7. Keep `src/lib/*` pure and unit-tested with Vitest. Run tests before saying something works.
8. Build the MVP first (withdrawal slip end to end), then the FD form, then stretch goals. Don't add anything listed under "Out of scope".
9. After each milestone, update `docs/PROGRESS.md` with what works, what's next and any new limitation found.
