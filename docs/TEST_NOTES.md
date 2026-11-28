# Day-1 speech test (Chrome hi-IN and en-IN)

Goal: find out what Chrome's Web Speech API actually returns for names, numbers, dates and Hinglish, so
`numbers.js`, `commands.js` and the per-field recognition language are built from real transcripts.

## How to run it

1. `docker compose up` (or `npm run dev`), then open **http://localhost:8080/lab.html** in Google Chrome.
   Use a normal window, not incognito, and a quiet room.
2. Fill in the **Speaker** box (label, age band, gender, first language) before each new speaker.
3. Pick the **Recognition language** and an **Item**, press **Listen**, and say the text on the yellow card.
   "Go to the next item" is on by default, so you can press Space on the Listen button for each item.
4. After each result, click **OK?** to mark it ✓ (alt 1 is what was said) or ✗, and add a note if needed.
   The **Parsed** column shows what the app's parsers make of it, marked automatically: ✓ correct, ~ only a later
   alternative was correct, ✗ wrong. You only judge what Chrome heard; the lab judges the parsing.
5. When you're done, press **Copy as Markdown** and paste the result under **Results** below.

## The steps

| Step | Language | What to do |
|---|---|---|
| 0 | — | Read the Environment box: Chrome version, Hindi voice name, on-device status. Nothing to say. |
| 1 | — | Play TTS items T1–T5 and write what you heard in each row's "What you heard" box. |
| 2 | hi-IN | Say every item in Names, Amounts, Digits, Dates, Yes / no, Commands and Hinglish, once, at normal speed. |
| 3 | hi-IN | Behaviour items B1–B4 (silence, a 2-second pause mid-name, a slow address, mic blocked). |
| 4 | en-IN | Repeat N1–N5, A1 and M1 (spoken in Hindi), M4, D1, Y1 (हाँ), Y4 (नहीं) and H1. |
| 5 | hi-IN | Other speakers: tick **Core set only** and record the 10 core items. About 3 minutes each. |

Step 5 speakers: 5–10 people, ideally at least 2 aged 60+, at least 2 women, and at least 1 whose first
language isn't Hindi. Optional: run Step 2 in Microsoft Edge too.

## What the results must answer

1. Does hi-IN return numbers as **digits** ("5000") or **words** ("पाँच हज़ार")? With ₹, commas or "रुपये"?
2. Under hi-IN, do English words come back in **Latin** ("mobile") or **Devanagari** ("मोबाइल", "फाइव")?
3. Does Chrome ever return **more than one alternative**?
4. How long a **pause** ends recognition (B2, B3)? Is an address cut off?
5. Are names more accurate with **en-IN** (Latin script) or with **hi-IN + translit**?
6. How does the Hindi TTS voice read digits, years and big amounts (T2, T3)?
7. Which error code, and after how many seconds, for silence (B1) and a blocked mic (B4)?

## Preliminary observations (headless Chrome, 27 Nov, before the real test)

- Chrome 158 on macOS exposes the unprefixed `SpeechRecognition`.
- `SpeechRecognition.available({ processLocally: true })` reported **"downloadable" for both hi-IN and en-IN**.
  PROJECT_CONTEXT T2 says en-IN is not on the on-device list. Check this in a normal Chrome window.
- Headless Chrome has **0 TTS voices** and `voiceschanged` never fires. The lab's 3-second wait handled it;
  `speech.js` must do the same (gap 11 in PROGRESS.md).

## Results

_Paste the "Copy as Markdown" output from the lab here, one block per run._

## Findings → decisions

_Filled in after the test: what each answer above means for numbers.js, commands.js and the field config._
