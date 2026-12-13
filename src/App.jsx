import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import StartScreen from './components/StartScreen.jsx';
import PromptScreen from './components/PromptScreen.jsx';
import FieldScreen from './components/FieldScreen.jsx';
import ReviewScreen from './components/ReviewScreen.jsx';
import Say from './components/Say.jsx';
import AnswerButtons from './components/AnswerButtons.jsx';
import TypedAnswer from './components/TypedAnswer.jsx';
import Keypad from './components/Keypad.jsx';
import MicProblem from './components/MicProblem.jsx';
import AfterPrint from './components/AfterPrint.jsx';
import { HindiVoiceBanner, VoiceDebug, VOICE_DEBUG } from './components/VoiceBanner.jsx';
import { BrowserBanner, useBrowserCheck } from './components/BrowserBanner.jsx';
import PrintedForm from './print/PrintedForm.jsx';
import { FORMS, usesKeypad } from './forms/index.js';
import { initialState, reduce, currentField, currentForm, nextTimeout, P } from './engine/flow.js';
import { useFlowRunner } from './engine/useFlowRunner.js';
import { createSpeech, browserSpeechEnv } from './lib/speech.js';
import { withDemo, DEMO_KEYPAD_MS } from './demo/demoSpeech.js';
import { stopMicMeters } from './lib/micLevel.js';
import { parseTrapParam } from './lib/trap.js';
import { getDemo } from './demo/scripts.js';
import DemoBanner from './components/DemoBanner.jsx';
import { SessionTools, StoredSessions } from './components/SessionTools.jsx';
import { withSessionLog, sessionExport } from './engine/sessionLog.js';
import { parseSessionParam, saveSession } from './lib/session.js';
import { putSessionDb } from './lib/sessionDb.js';
import Inspector from './components/Inspector.jsx';
import { inspectAction } from './engine/inspect.js';
import TimingPanel from './components/TimingPanel.jsx';
import { llmStep } from './engine/llmRoute.js';
import { llmAvailable, warmUp } from './lib/llmInterpret.js';

// The flow reducer, plus the research session log (?session=S1; off unless asked for, never in a demo).
const sessionReduce = withSessionLog(reduce);
/** Store the session the moment a turn is logged (not after the render), so a crash loses nothing logged. */
function persistSession(state) {
  const data = sessionExport(state);
  try {
    saveSession(window.localStorage, data);
  } catch {
    /* storage turned off or full: the export button still works */
  }
  putSessionDb(data); // the crash-safe copy (Chrome may not have written localStorage to disk yet)
}
// Writing the same session again only replaces it (same id), so React calling a reducer twice is harmless.
function appReduce(state, action) {
  const next = sessionReduce(state, action);
  if (next.session && next.session !== state.session && next.session.turns.length) persistSession(next);
  return next;
}
// The speaker id of a research session, from the URL; null (no logging) otherwise.
const SESSION_SPEAKER = typeof window === 'undefined' ? null : parseSessionParam(window.location.search);
/** A URL flag such as ?inspect=1. */
const urlFlag = (name) => typeof window !== 'undefined' && ['1', 'true', 'on', ''].includes(new URLSearchParams(window.location.search).get(name) ?? 'x');
const INSPECT_URL = urlFlag('inspect');
const PTT_URL = urlFlag('ptt'); // push-to-talk on from the start (the toggle in the top bar does the same)
// Mic timing: ?timing=1 shows mic start / mic open / speech start per question; ?earlymic=1 (opt-in, against rule 2)
// starts the mic during the last sentence of the question.
const SHOW_TIMING = urlFlag('timing');
const EARLY_MIC = urlFlag('earlymic');
// The LLM step (/api/llm): on by default when the server answers; ?llm=0 turns it off (no request at all),
// ?llm=1 turns it on without waiting for the check. Without /api (Docker/nginx), the app is rules-only.
const LLM_PARAM = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('llm');

export default function App() {
  // The real speech, which demo mode can feed with scripted answers (src/demo).
  const [speech] = useState(() => withDemo(createSpeech(browserSpeechEnv())));
  const [state, rawDispatch] = useReducer(appReduce, { forms: FORMS }, initialState);
  // Pipeline inspector (read-only): each answer is also run on a copy of the state, timed, and shown in the drawer.
  const [inspectOpen, setInspectOpen] = useState(INSPECT_URL);
  const [inspectRows, setInspectRows] = useState([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  // Every action carries the time it happened (the session log's timestamps; the flow ignores it).
  const dispatch = useCallback((action) => {
    const stamped = action.at ? action : { ...action, at: Date.now() };
    if (stamped.type === 'START') setInspectRows([]);
    try {
      const row = inspectAction(stateRef.current, stamped, { now: () => performance.now() });
      if (row) setInspectRows((rows) => [...rows.slice(-39), row]);
    } catch (error) {
      console.warn('[inspector]', error); // eslint-disable-line no-console -- never let the inspector stop an answer
    }
    rawDispatch(stamped);
  }, []);
  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'i') {
        event.preventDefault();
        setInspectOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A demo session never opens the print dialog by itself: its printed screen shows the form and a Print button.
  const demoSession = useRef(false);
  // Push-to-talk (off by default): the mic opens only while the big button is held. Never in a demo.
  const [pushToTalk, setPushToTalk] = useState(PTT_URL);
  const [timings, setTimings] = useState([]);
  const onTiming = useCallback((t) => {
    if (SHOW_TIMING) console.info('[mic timing]', t); // eslint-disable-line no-console
    setTimings((list) => [t, ...list].slice(0, 8));
  }, []);
  // AI toggle: is /api/llm there (checked once on load, then one warm-up request), and is it switched on?
  const [llmReady, setLlmReady] = useState(LLM_PARAM === '1');
  const [llmOn, setLlmOn] = useState(LLM_PARAM === '1');
  useEffect(() => {
    if (LLM_PARAM === '0') return undefined;
    let gone = false;
    llmAvailable().then((ok) => {
      if (gone || !ok) return;
      setLlmReady(true);
      setLlmOn(true);
      warmUp();
    });
    return () => {
      gone = true;
    };
  }, []);
  const llmOnRef = useRef(llmOn);
  llmOnRef.current = llmOn;
  // The LLM step for one answer (src/engine/llmRoute.js): null when the rules handle it alone. Never in a demo.
  const beforeAnswer = useCallback((action) => {
    if (!llmOnRef.current || demoSession.current) return null;
    return llmStep(stateRef.current, action);
  }, []);
  const status = useFlowRunner(state, dispatch, speech, {
    print: () => !demoSession.current && window.print(),
    pushToTalk: pushToTalk && !demoSession.current,
    earlyMic: EARLY_MIC,
    onTiming,
    beforeAnswer,
  });
  const browser = useBrowserCheck();

  // Voices load asynchronously (T7); start now so the first prompt doesn't wait for them.
  useEffect(() => {
    speech.loadVoices();
  }, [speech]);

  // Inactivity and after-print timers (decision D). Every turn, key press or tap starts the count again.
  const [activity, setActivity] = useState(0);
  useEffect(() => {
    const bump = () => setActivity((n) => n + 1);
    window.addEventListener('keydown', bump);
    window.addEventListener('pointerdown', bump);
    return () => {
      window.removeEventListener('keydown', bump);
      window.removeEventListener('pointerdown', bump);
    };
  }, []);
  const timer = nextTimeout(state);
  useEffect(() => {
    if (!timer) return undefined;
    const id = setTimeout(() => dispatch(timer.action), timer.ms);
    return () => clearTimeout(id);
    // timer is derived from phase and warned; re-arm on those, on each new turn and on activity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.warned, state.turn?.id, activity]);

  // Without the API, or off localhost/HTTPS, don't even try the mic: start with typing open. (In Brave or Opera
  // it is tried anyway: the banner warns, and the 'network' error then switches to typing.)
  const canListen = speech.canListen() && browser.problem !== 'insecure';
  // Every session starts by clearing a stuck or paused synthesizer (speech.prime()).
  const start = () => {
    stopMicMeters(); // the mic test must never hold the mic while recognition runs
    demoSession.current = false;
    speech.demo.clear();
    speech.prime();
    // Read-back check for user sessions (?trap=fieldA,fieldB): real sessions only, never a demo.
    // Research session log (?session=S1): real sessions only, never a demo.
    dispatch({ type: 'START', now: Date.now(), canListen, trap: parseTrapParam(window.location.search), session: SESSION_SPEAKER });
  };

  // Demo mode: the same START, with every answer coming from the script (the mic is never opened).
  const [demo, setDemo] = useState(null); // { id, index, total, note }
  const startDemo = (id) => {
    speech.demo.start(getDemo(id).steps, {
      onStep: (step, index, total) => setDemo((d) => d && { ...d, index, total, note: step.note || null }),
      onEnd: () => setDemo(null),
    });
    setDemo({ id, index: 0, total: getDemo(id).steps.length, note: null });
    demoSession.current = true;
    stopMicMeters();
    speech.prime();
    dispatch({ type: 'START', now: Date.now(), canListen: true });
  };
  const stopDemo = () => {
    speech.demo.stop();
    dispatch({ type: 'NEW_FORM' });
  };
  // Read-back check: log each answer to a deliberately wrong read-back (console, and window.__bolformTrapLog).
  const trapLogged = useRef(0);
  useEffect(() => {
    if (state.trapLog.length < trapLogged.current) trapLogged.current = 0; // a new session
    for (const entry of state.trapLog.slice(trapLogged.current)) {
      console.info(`[read-back check] ${entry.field}: read back "${entry.shown}" (real: "${entry.truth}"), user said ${entry.said === 'yes' ? 'हाँ (missed it)' : entry.said === 'no' ? 'नहीं (caught it)' : 'a correction (caught it)'}`); // eslint-disable-line no-console
    }
    trapLogged.current = state.trapLog.length;
    window.__bolformTrapLog = state.trapLog;
  }, [state.trapLog]);

  // Research session: each turn is stored as it is logged (appReduce); store once more when the page is hidden
  // or closed, the last moment the browser gives.
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    const flush = () => latest.current.session?.turns.length && persistSession(latest.current);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, []);

  // Back at the start screen (finished, timed out, declined): the demo is over.
  useEffect(() => {
    if (state.phase === 'idle') speech.demo.stop();
  }, [state.phase, speech]);
  const field = currentField(state);
  const form = currentForm(state);
  const submitKeypad = useCallback((digits) => dispatch({ type: 'ANSWER', alternatives: [digits], via: 'keypad' }), []);
  const keypadOpen = usesKeypad(field) && state.step === 'ask';
  // In a demo, the account number is "typed" on the keypad once the question has been asked.
  useEffect(() => {
    if (!demo || !keypadOpen || status.mode !== 'idle' || !speech.demo.peek()?.keypad) return undefined;
    const id = setTimeout(() => {
      const step = speech.demo.take();
      if (step?.keypad) dispatch({ type: 'ANSWER', alternatives: [step.keypad], via: 'keypad' });
    }, DEMO_KEYPAD_MS);
    return () => clearTimeout(id);
  }, [demo, keypadOpen, status.mode, state.turn?.id, speech]);
  const controls = (
    <>
      {state.micOff && state.micError && <MicProblem error={state.micError} lang={state.lang} />}
      {keypadOpen && (
        <Keypad
          key={`${field.id}-${state.attempts}-${state.turn?.id}`}
          lang={state.lang}
          mode={field.type === 'pan' ? 'pan' : 'digits'}
          maxDigits={field.digits?.max ?? 18}
          label={state.lang === 'en' ? field.label_en : field.label_hi}
          onSubmit={submitKeypad}
        />
      )}
      <AnswerButtons state={state} status={status} dispatch={dispatch} pushToTalk={pushToTalk && !demoSession.current} />
      {!usesKeypad(field) && (
        <TypedAnswer open={state.typedOpen} lang={state.lang} fieldType={field?.type} dispatch={dispatch} />
      )}
    </>
  );

  let screen;
  switch (state.phase) {
    case 'idle':
      screen = (
        <>
          {SESSION_SPEAKER && <StoredSessions speaker={SESSION_SPEAKER} onDeleted={() => dispatch({ type: 'SESSION_DELETE' })} />}
          <StartScreen onStart={start} onDemo={startDemo} speech={speech} />
        </>
      );
      break;
    case 'language':
    case 'consent':
    case 'choose_form':
      screen = (
        <PromptScreen state={state} status={status}>
          {controls}
        </PromptScreen>
      );
      break;
    case 'field':
      screen = (
        <FieldScreen state={state} status={status} dispatch={dispatch}>
          {controls}
        </FieldScreen>
      );
      break;
    case 'review':
      screen = (
        <ReviewScreen state={state} status={status} dispatch={dispatch}>
          {controls}
          <SessionTools state={state} dispatch={dispatch} />
        </ReviewScreen>
      );
      break;
    case 'printed':
      screen = (
        <AfterPrint state={state} status={status} dispatch={dispatch} demo={demoSession.current}>
          <SessionTools state={state} dispatch={dispatch} />
        </AfterPrint>
      );
      break;
    default:
      screen = null;
  }

  let hold = null;
  if (state.warned) {
    hold = <Hold text={P.stillThere} lang={state.lang} onContinue={() => dispatch({ type: 'STILL_HERE' })} />;
  } else if (state.paused) {
    hold = <Hold text={state.prompt} lang={state.lang} onContinue={() => dispatch({ type: 'RESUME' })} />;
  }

  return (
    <>
      {SHOW_TIMING && <TimingPanel rows={timings} />}
      <div className="app">
        <header className="topbar">
          <span className="topbar__bank">Demo Bank</span>
          <span className="topbar__app">
            Bol-Form · <span lang="hi">बोल-फ़ॉर्म</span>
          </span>
          {llmReady && (
            <label className="topbar__ai" title="AI reads hard answers; the rules still check every one">
              <input type="checkbox" checked={llmOn} onChange={(event) => setLlmOn(event.target.checked)} />
              <span lang="en">AI</span>
            </label>
          )}
          <label className="topbar__ptt">
            <input type="checkbox" checked={pushToTalk} onChange={(event) => setPushToTalk(event.target.checked)} />
            <span lang="hi">दबाकर बोलें</span> · <span lang="en">Push to talk</span>
          </label>
        </header>

        {demo ? <DemoBanner demo={demo} lang={state.lang} onStop={stopDemo} /> : <BrowserBanner check={browser} />}
        <HindiVoiceBanner speech={speech} lang={state.lang} />

        <main className={`app__main app__main--${state.phase}`}>
          {hold || screen}
        </main>

        <footer className="footer">
          <span lang="en">
            {SESSION_SPEAKER
              ? `Research session ${SESSION_SPEAKER}: answers are logged on this device until exported or deleted. Mock data only.`
              : 'Mock data only. Nothing you say is stored.'}
          </span>
          <a href="/lab.html">Speech lab</a>
        </footer>
        {VOICE_DEBUG && <VoiceDebug speech={speech} />}
      </div>

      {inspectOpen ? (
        <Inspector
          rows={inspectRows}
          onClose={() => setInspectOpen(false)}
          canSend={state.phase !== 'idle'}
          onTranscript={(text) => status.answer({ type: 'ANSWER', alternatives: [text], via: 'voice' })}
        />
      ) : (
        <button type="button" className="inspector-toggle" onClick={() => setInspectOpen(true)}>
          🔍 <span className="inspector-toggle__text">Inspector</span>
        </button>
      )}

      {/* Hidden on screen; the only thing on the page when printing. */}
      {form && ['review', 'printed'].includes(state.phase) && (
        <PrintedForm form={form} values={state.values} startedAt={state.startedAt} />
      )}
    </>
  );
}

/** Paused ("रुको") or the inactivity warning: one big button to carry on, nothing else on screen. */
function Hold({ text, lang, onContinue }) {
  return (
    <section className="panel prompt-screen">
      <Say text={text} lang={lang} className="prompt-screen__text" />
      <button type="button" className="btn btn--huge" onClick={onContinue} autoFocus>
        <span className="btn__mic" aria-hidden="true">
          ▶
        </span>
        <span className="btn__text">
          <span lang="hi">जारी रखें</span>
          <span lang="en">Continue</span>
        </span>
      </button>
    </section>
  );
}
