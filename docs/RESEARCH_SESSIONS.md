# Research sessions: running one end to end

For testing with real users. The app records no audio. With `?session=<id>` it keeps a log of each turn: what Chrome
heard, what the app understood, and what happened next. Speakers answer from a mock card, never with their own details.

## Before the session

1. Pick a card for each speaker in [evals/cards/re-kyc-cards.json](../evals/cards/re-kyc-cards.json) (A, B or C),
   and map the speaker id to it under `"speakers"` (for example `"S4": "B"`). Print or read the card to the speaker.
   Card A has no address change; B and C change the address, and C has a separate mailing address.
2. Use Chrome or Edge on a laptop with internet access. Open:
   `http://localhost:8080/?session=S4` (add `&trap=name,income` to also test whether they catch a wrong read-back).
3. The yellow note on the start screen says "Research session mode: speaker S4", and the footer says answers are
   logged on this device.

## During the session

- Tap **Tap to start** and let the speaker fill the Re-KYC form from the card. Don't help unless the app hands over
  to staff. That moment is in the log.
- Never use a demo button for a session: demos are never logged.

## After the session

1. On the review screen (or the done screen after printing), press **💾 Export session**. It downloads
   `S4_<date>_<time>.json`. If the tab was closed or the browser crashed, reopen `/?session=S4`: the last 5
   sessions are listed at the top of the start screen, each with an Export button (from the IndexedDB copy when
   it has more turns).
2. Import it as eval cases:
   ```bash
   node evals/import-session.js ~/Downloads/S4_2026-12-08_1405.json
   # or with another cards file / card:  node evals/import-session.js S4.json my-cards.json --card B
   ```
   This writes `evals/cases/real-user-S4-<date>.jsonl`. Each voice answer becomes one case, with
   `input` = what Chrome heard (all alternatives) and `expected` = the card value. Each answer to a read-back
   becomes a `readback` case: the expected answer is yes if the read-back matched the card, and no if it didn't
   or was a trap.
3. Label the flagged cases by hand. Cases with `"needs_label": true` are skipped by the runner. A case is flagged
   when the value that was kept differs from the card (the speaker said their own answer, or missed a
   misrecognition), and also for the read-back of a keypad number. `label_reason` says why. Set `expected` to what
   was actually said (or `{"behaviour":"re-ask"}`), and delete `needs_label`.
4. Give the new cases a split and run the evals:
   ```bash
   npm run eval:cases   # split
   npm run eval         # dev split → evals/report.md
   ```
5. Press **Delete all session data** (on the review, done or start screen) once the file is exported and copied.

## What the log holds

One file per session, in format `bol-form-session/1`. It holds the speaker id, the start time, the form, the
language, the `?trap` fields and their log, the final values, and one entry per turn:

| key | meaning |
|---|---|
| `at`, `t` | time (epoch ms) and seconds since the start |
| `phase`, `fieldId`, `step` | where it was: language / consent / choose_form / field (`ask` or `confirm`) / review |
| `question` | what the app had just said |
| `via` | voice, typed (the typed fallback), keypad, button |
| `heard` | every recognition alternative, in Chrome's order |
| `listen` | interim and final texts with times, recognition errors, silent restarts, `questionEndToSpeechStartMs`, `questionEndToFinalMs` |
| `error` | a recognition error (no-speech, network, not-allowed…) |
| `understood` | what was read back |
| `saved` | values stored by this turn |
| `outcome` | saved, read-back, correction (no or a new value at the read-back), re-ask, handoff (third failure), skipped, moved, recognition-error, next |
| `attempts` | failed tries at this question so far |
| `trap` | `{ shown, truth }` when a wrong read-back was given; `{ said, caught }` when it was answered |

**Not kept:** audio, device or browser details, and anything typed on the keypad. The customer ID and PAN are
masked (`•••••••00`, length kept). The log holds only what was said or tapped into the app.

## Limits

- The times come from Chrome's events. `questionEndToSpeechStartMs` uses `speechstart`, or the first result if Chrome
  doesn't send `speechstart`.
- Each turn is written the moment it is logged, to localStorage and to IndexedDB. Chrome writes localStorage
  to disk in throttled batches: when headless Chrome was killed, localStorage kept 21 of 30 turns, while the
  IndexedDB copy (strict durability) kept all 30, and the start screen offers the fuller copy. Still, export
  before closing the tab.
- A card answer the speaker changed on purpose can't be told apart from a misrecognition they missed. Both are
  flagged for a hand label.
