# Mic timing experiment (branch `exp/mic-timing`)

Question: how long after a question ends can the person start answering, and can that wait be removed?

## What changed on this branch
- The 300 ms quiet gap between the end of the question and starting the mic is gone (`GAP_MS = 0`). The mic is asked
  to start the moment Chrome says the voice has finished.
- `?timing=1` shows a panel (bottom right) with, per question, from the end of the question:
  - **mic start**: when the app asked Chrome to start the mic
  - **mic open**: when Chrome really captured (`audiostart`); this is when "🎤 अब बोलिए" appears
  - **speech**: when the person started speaking (negative = they spoke before the mic was open: words lost)
  The same numbers are in the console (`[mic timing]`) and, with `?session=…`, in the exported session.
- `?earlymic=1` (experiment, against CLAUDE.md rule 2 "never listen while speaking"): the mic starts while the last
  sentence (the question) is being said, so it is already open when the question ends. What it hears before the
  question ends (the app's own voice, or someone talking over it) is dropped. "अब बोलिए" still appears only at the end.

## How to test
1. `docker compose up --build` (or `npm run dev`), Chrome, mic allowed for the page.
2. Open `http://localhost:8080/?timing=1`: answer 5–10 questions the way an elderly user would (straight away).
3. Open `http://localhost:8080/?timing=1&earlymic=1`: the same questions.
4. Compare the **mic open** column. On main it was mic start ≈ 300 ms, then Chrome's own start-up on top.
5. With speakers (not headphones), watch whether early mode ever takes the app's own words as the answer.
