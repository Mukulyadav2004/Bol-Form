# Bol-Form: how it works

Everything here was checked against the repo on 13 Dec 2026, at commit `06be2c0` on branch `feat/llm-interpret`. Where
something is not built or not run, it says so.

## 1. Status

- **Current branch:** `feat/llm-interpret`. It holds everything on `main` plus three commits: the elderly UI
  (`fe3787f`), the end-to-end fixes (`662dee1`) and the LLM layer (`06be2c0`). **None of it is merged to main.**
- **main** is at `d4695e9`: rules only, with no LLM. It is the only branch pushed to GitHub.
- **demo-safe tag:** it exists on `662dee1` and is pushed. That is the last version before the LLM was added.
- **Deployed:** **not known from the repo.** There is no `.vercel/` folder and no Vercel CLI on this machine, and no
  Vercel preview of `feat/llm-interpret` has been made (**not run**). If Vercel is linked to GitHub, it can only be
  building `main`, the only pushed branch. The Docker app at http://localhost:8080 runs whatever was last built,
  and it never has `/api/llm`.
- **LLM providers:**
  - Active: **Gemini only**, model `gemini-3.5-flash-lite` with thinking set to `MINIMAL`.
  - Groq: **not built**. There is no Groq code anywhere.
  - A local OpenAI-compatible server, such as LM Studio: built but off. It is switched on by `LLM_PROVIDER=local`,
    and it **replaces** Gemini rather than backing it up. **Never run** live.

## 2. File tree (src/, api/, evals/)

```
api/llm.js                 Vercel serverless function for /api/llm; passes to src/server/llmCore.js
src/main.jsx               starts React, loads the bundled Hindi font
src/App.jsx                the app shell: state, runner, AI toggle, LLM wiring, screens
src/engine/
  flow.js                  THE brain: one pure reducer (state + action -> new state) for the whole conversation
  runner.js                connects flow.js to speech: speak, listen, LLM filler, deliver the answer
  useFlowRunner.js         React hook around runner.js
  llmRoute.js              decides IF the LLM is asked, and turns a checked LLM reply into a normal answer
  inspect.js               builds the Pipeline Inspector's step-by-step view of one answer (read-only)
  sessionLog.js            optional research log (?session=S1), wraps the reducer
src/lib/                   pure functions, all unit-tested
  speech.js                the only file that touches Chrome's Web Speech API (listen + speak)
  numbers.js               spoken numbers -> values (lakh, fractions, ranges, decimals, dates) and back to words
  validators.js            one validator per field type; pickValid tries Chrome's alternatives in order
  commands.js              yes/no, option picking with negation, universal commands (repeat/back/help/pause/restart)
  cleanup.js               removes fillers and lead-ins ("जी मेरा नाम तो…"), handles "X नहीं, Y" corrections
  address.js               splits a spoken address into house/gali/landmark/village/city/state; state from PIN
  translit.js              Devanagari -> English BLOCK CAPITALS (with 75 hand-written exceptions)
  privacy.js               finds and blanks spoken ID numbers (Aadhaar, PAN, OTP, PIN, account)
  llmPrompt.js             the LLM's system prompt, JSON schemas, and request checking
  llmInterpret.js          calls /api/llm with a 3 s timeout, then checks the reply (evidence, options, amounts)
  text.js                  shared text helpers (word keys, spelling-insensitive matching)
  browser.js               can this browser do voice? (Chrome/Edge check)
  micLevel.js              mic level bar for the start-screen mic test
  session.js, sessionDb.js research-session storage helpers
  trap.js                  research-only "wrong read-back" check (?trap=)
  speech.fakes.js          fake Web Speech API for tests only
src/server/llmCore.js      server side of /api/llm: holds the key, calls Gemini (or local), rate-limits
src/forms/
  index.js                 form registry; askIf logic; which fields are askable now
  withdrawal.json          withdrawal slip, 6 fields
  fd.json                  fixed deposit form, 17 fields
  rekyc.json               Re-KYC form, 34 fields
src/components/            the screens: StartScreen, PromptScreen, FieldScreen + QuestionPanel (one question per
                           screen), Keypad, AnswerButtons (big buttons, start again), TypedAnswer, ReviewScreen,
                           AfterPrint, StatusLine, Inspector, MicProblem, MicTest, VoiceTest, banners, TimingPanel
src/print/                 PrintedForm.jsx + layout.js + print.css: the paper form in HTML/CSS for window.print()
src/demo/                  Demo mode: scripted answers played through the real engine
src/e2e/                   driver.js + rekyc.e2e.test.js: the whole Re-KYC form end to end
src/lab/                   developer speech lab page (lab.html) from the day-1 Chrome tests
*.test.js                  next to each module (29 test files)
evals/
  run.js                   runs every case through the REAL app code and scores it; --llm, --limit, --source
  generate.js              makes generated.jsonl from templates;  prepare.js: makes the dev/held-out split
  lib/score.js             what counts as correct / near / re-ask / handoff / false accept
  lib/split.js, rng.js     the fixed 70/30 dev/held-out split
  lib/cases.js, neon.js    read cases; translate neon cases' field names
  lib/report.js            writes evals/report.md
  lib/sessionCases.js, import-session.js   turn a recorded voice session into cases
  cases/*.jsonl            the datasets (section 7);  results/  one JSON + MD file per run
scripts/gemini-models.mjs  lists models the key can use, times each Flash / Flash-Lite model
```

## 3. One answer, end to end

**(a) A rules field: "जी मेरा नाम तो राम किशन है" → RAM KISHAN**

1. `speech.js listen()`: Chrome returns up to 3 alternatives (`maxAlternatives = 3`). On desktop the answer ends 1.8 s
   after the last word.
2. `runner.js listenAndDispatch` → `deliver()` → `beforeAnswer` (App.jsx) → `llmRoute.js llmStep` → `planLlm`.
   `planLlm` runs `scrubSensitive` (nothing found), then `matchCommand` (no command). Name is a **rules-first** field
   and `pickValid` already succeeds, so it returns `null`. **No LLM call.**
3. `dispatch({type:'ANSWER', tier:1})` → `flow.js reduce`, case `ANSWER`: it runs `scrubSensitive` again on every
   alternative (the real privacy step), then `answer()` (checks pause / restart / help) → `answerField`
   (`matchCommand` again).
4. `validators.js pickValid` → `validate` → `validateName` → `cleanup.js cleanFreeText` gives "राम किशन" →
   `translit.js toBlockCapitals` gives **RAM KISHAN**.
5. `toConfirm`: read-back "आपने कहा: राम किशन। सही है?". The user says "हाँ" → `readBackOf` = yes →
   `acceptPending` → `goNext`.
6. After the last field: `enterReview` (ReviewScreen) → `printForm` → `PrintedForm.jsx` / `layout.js` →
   `window.print()`.

**(b) An LLM field: "भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है" → VOTER ID**

1. Same listen, then `planLlm`: no ID number (only the names of documents), no command. `id_doc` is a choice, so it
   is **LLM-first**, and `planLlm` returns a plan.
2. `runner.js` sets the status to "सोच रहा हूँ…" and says **"जी, एक पल…"** while the call runs. The mic stays off.
3. `llmInterpret.js interpret` → `POST /api/llm` (3 s browser timeout) → `api/llm.js` → `llmCore.js handleLlm` →
   `cleanRequest` → `llmPrompt.js buildPrompt` → `callGemini` (key in a header, 8 s server timeout) →
   `parseModelJson`.
   Gemini's real reply: `{"status":"ok","value":"voter","evidence":"हाँ वोटर आईडी है"}`.
4. `llmRoute.js applyLlmReply` → `checkReply`: `evidenceFound` (the words are in the transcript), and "voter" is a
   real option, so the reading becomes `option:voter`. Then `pickValid` must accept it. It is tagged
   `tier: 2, llmMs, llmVerdict:'validated'`.
5. `dispatch` → `reduce` → `scrubSensitive` → `answerField` → `validateChoice('option:voter')` → **VOTER ID** →
   `toConfirm` read-back → the same steps as (a).

Without the LLM, the rules alone also get VOTER ID for this sentence, using the negation logic in `commands.js`.

## 4. Each module, with one real example

| Module | What it does (in short) | Real input → output |
|---|---|---|
| **Numbers** (`numbers.js parseAmountRange`, `validators.js` periods) | Reads Hindi/English number words, fractions (डेढ़, ढाई, सवा), spoken decimals ("पॉइंट"), and ranges (से / या / to). A range gives `{min,max}` instead of a sum. True compounds ("दो लाख पचास हज़ार") still add. For income, month words ×12, week ×52, a daily amount asks for the number of days, and an amount under 1 lakh with no period asks "महीने का या साल का?". | "डेढ़ से दो लाख" → min 150000, max 200000 · "एक पॉइंट दो पांच लाख" → 125000 · "दो लाख पचास हज़ार" → 250000 · "महीने का दस हज़ार" → 120000 a year → 1-3 LAC · "पचास हज़ार" → asks "महीने का या साल का?" |
| **Option picker** (`commands.js matchChoice`, `negatedOptions`; `validateChoice`) | Finds which options are mentioned. An option said with ना / नहीं / कोनी / नी in the same clause is ruled out. An option said both ways still counts. If nothing positive is left, it asks again. | The voter-ID sentence → `voter` / VOTER ID |
| **Filler and lead-in remover** (`cleanup.js cleanFreeText`) | Drops "जी", "मेरा नाम", "तो", "है" and restarts before transliterating. Address and place fields use `address.js placeName` / `foldPlaces`. | "जी मेरा नाम तो राम किशन है" → "राम किशन" |
| **Corrections** (`cleanup.js numberCorrection`, shared by the validators) | In "X नहीं, Y", "sorry Y" or "मतलब Y" it keeps Y and never adds the two. "X नहीं" alone asks again. | "98765, सॉरी, 98764 43210" → "98764 43210" · "तीन लाख नहीं, चार लाख" → 400000 → 3-5 LAC |
| **Transliteration** (`translit.js toBlockCapitals`) | Rule-based Devanagari → popular Indian English spelling (schwa deletion, nasals), plus a dictionary of 75 exceptions. | "बलेवा" → BALEWA · "गुरुग्राम" → GURUGRAM · "राम किशन" → RAM KISHAN |
| **Validators** (`validators.js`) | One per type: name, text, mobile, PIN, account, PAN, yes/no, band, amount, date, choice, months, address part. `pickValid` tries Chrome's alternatives in order and keeps the first valid one. Errors become spoken explanations (`explainError`). | "नौ आठ सात छह पांच चार तीन दो एक शून्य" → 9876543210, read back in two groups |
| **Flow engine** (`flow.js reduce`; forms in JSON) | One pure function: state + action → new state. It covers start → language → consent → form choice → each field (ask → read-back) → review → print. Each form is a JSON list of fields; `askIf` asks a field only when another answer matches. | rekyc.json `p_house`: `askIf: {"field":"changed","equals":"yes"}`, so the address is asked only if the address changed |
| **ID scrubbing** (`privacy.js scrubSensitive`) | Blanks long digit runs and ID numbers before anything is stored, shown or sent to the LLM. Keypad input is exempt, because that is where account numbers belong. | "आधार है, नंबर 1234 5678 9012" → "आधार है, नंबर •••" (found: true) |
| **Universal commands** (`commands.js matchCommand`) | Checked before reading any field, and only when they are the whole answer. | "दोहराओ" → repeat · "पीछे" → back · "मदद" → help (staff) · "रुको" → pause · "नया फ़ॉर्म" → restart · "मंदिर के ठीक पीछे" → no command |

## 5. The LLM layer

**When it is used** (`llmRoute.js llmModeOf` / `planLlm`):
- **LLM-first:** choices (ID document, occupation, residence type, relation; not gender), source of funds
  (multi-select), income, the address-changed yes/no, declaration place, village/city, landmark, house/street. These
  are free-speech answers where people talk around the point, so they gain most from an LLM.
- **Rules-first:** name, dates, mobile, PIN, gender, and plain yes/no. The LLM is asked only if the rules fail, because
  the rules are already exact for these and an LLM adds risk (invented digits).
- **Never:** keypad fields (customer ID, PAN; they must not be spoken or sent), the read-back step, the follow-up
  questions ("महीने का या साल का?", the days question), the opening screens, button taps, any answer where a spoken ID
  number was found, and any universal command.

**Provider order:** Gemini → rules. There is no second provider (**Groq: not built**). The local provider only
replaces Gemini when `LLM_PROVIDER=local` is set.

**Time limits:**
- Browser: 3 s (`LLM_TIMEOUT_MS`).
- Server, waiting for Gemini: 8 s.
- Vercel function: `maxDuration` 10 s.
- The browser's 3 s is the real limit for the user. After it, the answer goes to the rules.
- The server also rate-limits to 40 calls a minute per instance.

**Where the key lives:**
- Only in the server env var `GEMINI_API_KEY`: `.env.local` locally (gitignored) or Vercel's settings.
- `src/server/llmCore.js` reads it and sends it in the `x-goog-api-key` header.
- It is never a `VITE_` variable, so it is never in the browser bundle. Anyone could read it there.
- The server builds the prompt itself from a structured request (field kind, transcript up to 400 characters, option
  ids), so `/api/llm` can't be used as a free general-purpose chatbot.

**The JSON the LLM must return** (enforced with `responseJsonSchema`, temperature 0):
- `{"status":"ok","value":<option id(s) or clean text>,"evidence":"<exact words>"}`
- Income: `{"status":"ok","amount":n,"period":"year|month|day|unknown","is_range":bool,"min":n,"max":n,"evidence":"…"}`
- `{"status":"handoff","reason":"taboo|unknown_dob|defer_to_card"}` → staff handoff.
- `{"status":"ambiguous"}` → the rules handle it.

Income returns an amount and a period, never a bracket. Our tested code does the ×12 maths and picks the bracket, so a
model can't silently choose the wrong band, and the read-back can say "महीने का दस हज़ार, यानी साल का एक लाख बीस हज़ार".

**Safety checks on every LLM reply** (`llmInterpret.js checkReply`, then `pickValid`):
1. The evidence must appear word for word in what was heard (`evidenceFound`).
2. For text answers, every word and digit in the value must have been said.
3. An option must be one of the field's real options.
4. An income amount must match what our own number reader gets from the evidence, within 1%.
5. The field's validator must accept the result.
6. **The read-back still happens.** The user hears the value and says yes or no.

If any check fails, the original words go to the rules, as if there were no LLM.

**Speed tricks:**
- The filler "जी, एक पल…" plays during the call.
- One warm-up request goes out when the page loads.
- p50 / p95 `llmMs` is measured and shown in the Inspector header and in the eval report.

**Toggle and Inspector:**
- The top-bar **AI** checkbox appears only if `/api/llm` answers. `?llm=0` forces rules-only, `?llm=1` forces it on.
- Inspector cards say "Rules", or "LLM · N ms · evidence: '…' → validated / rejected (reason) / handoff", plus the
  LLM's reading.

## 6. The data

- **Word lists** (mostly in `validators.js`, `numbers.js`, `commands.js`, `cleanup.js`): negation words, yes words,
  don't-know phrases, period words (MONTHLY, WEEKLY, DAILY, YEARLY, PENSION), range words (से / या / to / बीच),
  decimal-point words, and the commands list.
- **Transliteration exceptions:** 75 entries in `translit.js EXCEPTIONS` (SINGH, PRADESH, BALEWA, GURUGRAM…).
- **Forms:** `withdrawal.json` (6 fields), `fd.json` (17), `rekyc.json` (34).
- **Income brackets** (rekyc.json): under 50,000 · 50,000–1 L · 1–3 L · 3–5 L · 5–7.5 L · 7.5–10 L · 10–15 L ·
  over 15 L.
- **Address data:** a state list and PIN-prefix → state table in `address.js`.

**Eval datasets** (`evals/cases/`):

| File | Source | Cases | Split |
|---|---|---|---|
| generated.jsonl | template-generated | 1236 | 867 dev / 369 held-out |
| neon.jsonl | written by others ("neon"), never edited | 700 | split at run time |
| real-bugs.jsonl | real bugs found in testing | 23 | 14 dev / 9 held-out |
| commands.jsonl | universal commands | 23 | dev |
| e2e-owner.jsonl | the owner's end-to-end test answers | 19 | dev |
| ranges.jsonl | ranges and regressions | 37 | dev |
| income-rules.jsonl | corrections, periods, पेंशन, दिहाड़ी | 24 | dev |
| form-choice.jsonl | Re-KYC / form-choice aliases | 12 | dev |

- **Real-user cases:** **none yet.** `import-session.js` can turn a recorded voice session into cases, but none have
  been imported.
- **Held-out split:** never run during development.

## 7. Results (real numbers only)

| What | Result |
|---|---|
| Unit tests | **1125 pass** (29 files) at `06be2c0` |
| Dev eval, rules only (all) | 1442 scored: 1180 correct, 7 near, 101 re-ask, **154 false accepts (10.7%)** |
| Dev eval, rules + LLM (all 1442) | **not run** (only a 100-case sample, below) |
| 100-case sample (cases where the LLM step runs), rules only | 94 scored: 77 correct, 10 re-ask, **7 false accepts** |
| Same 100, rules + Gemini | 97 scored: 89 correct, 1 re-ask, 1 handoff, **6 false accepts**. LLM verdicts: 73 validated, 16 ambiguous, 7 rejected, 4 handoff |
| Owner's 19 end-to-end answers, rules + Gemini | **19 / 19 correct** (17 validated by LLM, 1 ambiguous → rules, 1 not sent) |
| Whole-form e2e, rules only (`npm run test:e2e`) | pass: PLACE BALEWA; CITY BALEWA, GURUGRAM; STATE HARYANA (from PIN); "1 लाख से 1.25 लाख" → 1-3 LAC; voter sentence → VOTER ID; address-change YES path asks house → city → PIN → state → mobile |
| Whole-form e2e with the LLM on | **not built** (no full-form script with live LLM; the 19 answers above were sent one at a time) |
| Gemini latency, model script (3 calls) | 0.76 / 1.85 / 2.15 s, median **1.85 s** |
| LLM latency in the eval | **not valid.** The eval's own 4.5 s wait between calls is counted inside `llmMs` (reported p50 4.5 s / p95 4.8 s), so it doesn't measure Gemini. |
| LLM p50/p95 in the real app | **not run** (shows in the Inspector during your voice test) |
| Rules latency | about 1 ms per answer (p95 2 ms) |
| Vercel preview | **not run** |

**Be ready to say:**
- The scored counts in the 100-case sample differ (94 vs 97) because some cases move between "scored" and "planned
  feature".
- 4 of the 6 LLM false accepts were LLM readings that passed every check, for example "यू पी" → YU PI instead of
  UTTAR PRADESH, and "हाँ, मोबाइल 9876543210 है" → mobile-only instead of yes.

## 8. Every fallback path

- **Chrome mishears:** up to 3 alternatives are tried, and the first valid one wins. The read-back catches the rest.
  `confidence` is never used.
- **Unclear answer:** it asks again with a spoken explanation. After 3 tries it hands over to staff and opens the
  typed box.
- **The LLM is slow, errors, or returns bad JSON:** the rules handle the original words, with no message.
- **The LLM gives a value without evidence, or an invalid option:** rejected (`rejected:…` in the Inspector), and the
  rules handle it.
- **The LLM says ambiguous:** the rules. **The LLM says handoff:** staff handoff (the help command).
- **"नहीं" at the read-back:** it asks the question again. A corrected value can be said straight away.
- **Wi-Fi drops:** the LLM fails, so rules only. Chrome's Hindi recognition may also need the network; on a
  `network` error the app says a calm message and opens the typed box. Typing goes through the same pipeline.
- **Mic permission denied or no mic:** a calm Hindi message, the fix steps (MicProblem), the typed box and big buttons.
  Silence (`no-speech`) gets one quiet retry, then the buttons and typed box.
- **An ID number is spoken aloud:** it is blanked to ••• before storing, showing or any LLM call, and the user is told
  not to say it. Account numbers, customer IDs and PAN use the keypad and are never spoken.
- **The whole AI is missing** (Docker build, no key): `/api/llm` doesn't answer, so the toggle is hidden and the app
  runs rules-only with no message.

## 9. The 10 hardest judge questions

1. **Why not use only an LLM?** An LLM can invent a digit or pick the wrong bracket, and on a bank form that is a
   wrong form signed by an elderly person. So the LLM only *suggests*. Our tested rules check every suggestion, and
   the person confirms it by voice.
2. **Why add an LLM at all?** People don't answer like forms: "आधार तो ना है, पैन भी ना है, हाँ वोटर आईडी है". The rules
   handle many such answers, but the LLM covers the long tail of dialect and roundabout phrasing. On our 100-case
   sample it raised correct answers from 77 to 89.
3. **What if the LLM is wrong?** Its answer must quote words that are really in the transcript, must be an allowed
   option, and must pass the same validator as the rules. Then the user still hears the read-back and can say
   "नहीं".
4. **What is the build depth beyond the APIs?** The Hindi number parser (fractions, ranges, decimals, corrections),
   the negation-aware option picker, rule-based transliteration, the pure state-machine flow engine with JSON forms,
   ID scrubbing, and an eval harness running about 1,450 dev cases through the real code. All of it works with no API
   at all.
5. **What happens if the internet drops?** The LLM call fails within 3 s and the rules carry on, with no error shown.
   If Chrome's own speech recognition also needs the network, the app says so calmly and the person can tap buttons
   or type.
6. **Why Gemini 3.5 Flash-Lite?** We listed every model our key can use and timed the Flash and Flash-Lite ones on a
   real answer. Flash-Lite was the fastest correct one (median 1.85 s), with thinking set to minimal, temperature 0,
   and JSON-schema output.
7. **Isn't 2 s too slow for elderly users?** The app says "जी, एक पल…" right away so there is no silent gap, and a
   warm-up call runs on page load. Anything over 3 s goes to the rules instead of making the person wait.
8. **How do you protect privacy?** We never ask for Aadhaar numbers, PINs or OTPs. Spoken ID numbers are blanked
   before anything sees them, and account numbers use an on-screen keypad. The API key stays on the server, and the
   LLM only gets one answer's text, never the form.
9. **How do you know it works?** 1125 unit tests, a scored eval with a held-out split we don't look at during
   development, and a whole-form end-to-end test. We track false accepts, where the app is confidently wrong, as the
   main number: currently 10.7% on dev with rules only.
10. **Why not fine-tune or run a model on the device?** It's out of scope for a hackathon, and the rules already run on
    the device. The server code can point to a local OpenAI-compatible model (`LLM_PROVIDER=local`), but we haven't
    tested that live.

## 10. My 60-second explanation

"Bol-Form fills a paper bank form by talking in Hindi. Chrome's speech recognition gives us what was said, and a pure
state machine asks one question at a time from a JSON description of the form. Every answer first goes through
privacy scrubbing, so spoken ID numbers are blanked, and a check for commands like 'दोहराओ' or 'मदद'. For free answers
like 'which ID do you have' or 'what is your income', we can ask Gemini Flash-Lite, on our server so the key never
reaches the browser, what the person meant. It must quote their exact words, and it never picks the income bracket;
it gives the amount and period and our rules do the maths. Our tested rules then validate everything, the app reads
the answer back, and the person says yes or no. Names and addresses become English block capitals with our own
transliterator, and the form prints from HTML. If the AI or the internet fails, the app silently runs on rules, and
there are always big buttons and a typed box."
