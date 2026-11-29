import { useCallback, useEffect, useReducer, useState } from 'react';
import StartScreen from './components/StartScreen.jsx';
import PromptScreen from './components/PromptScreen.jsx';
import FieldScreen from './components/FieldScreen.jsx';
import ReviewScreen from './components/ReviewScreen.jsx';
import Say from './components/Say.jsx';
import AnswerButtons from './components/AnswerButtons.jsx';
import TypedAnswer from './components/TypedAnswer.jsx';
import Keypad from './components/Keypad.jsx';
import PrintedForm from './print/PrintedForm.jsx';
import { FORMS } from './forms/index.js';
import { initialState, reduce, currentField, currentForm } from './engine/flow.js';
import { useFlowRunner } from './engine/useFlowRunner.js';
import { createSpeech, browserSpeechEnv } from './lib/speech.js';

export default function App() {
  const [speech] = useState(() => createSpeech(browserSpeechEnv()));
  const [state, dispatch] = useReducer(reduce, { forms: FORMS }, initialState);
  const status = useFlowRunner(state, dispatch, speech);

  // Voices load asynchronously (T7); start now so the first prompt doesn't wait for them.
  useEffect(() => {
    speech.loadVoices();
  }, [speech]);

  const start = () => dispatch({ type: 'START', now: Date.now(), canListen: speech.canListen() });
  const field = currentField(state);
  const form = currentForm(state);
  const submitKeypad = useCallback((digits) => dispatch({ type: 'ANSWER', alternatives: [digits], via: 'keypad' }), []);
  const keypadOpen = field?.type === 'keypad' && state.step === 'ask';
  const controls = (
    <>
      {keypadOpen && <Keypad key={`${field.id}-${state.attempts}-${state.turn?.id}`} lang={state.lang} onSubmit={submitKeypad} />}
      <AnswerButtons state={state} status={status} dispatch={dispatch} />
      {field?.type !== 'keypad' && (
        <TypedAnswer open={state.typedOpen} lang={state.lang} fieldType={field?.type} dispatch={dispatch} />
      )}
    </>
  );

  let screen;
  switch (state.phase) {
    case 'idle':
      screen = <StartScreen onStart={start} />;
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
        </ReviewScreen>
      );
      break;
    default:
      screen = null;
  }

  return (
    <>
      <div className="app">
        <header className="topbar">
          <span className="topbar__bank">Demo Bank</span>
          <span className="topbar__app">
            Bol-Form · <span lang="hi">बोल-फ़ॉर्म</span>
          </span>
        </header>

        <main className={`app__main app__main--${state.phase}`}>
          {state.paused ? <Paused state={state} dispatch={dispatch} /> : screen}
        </main>

        <footer className="footer">
          <span lang="en">Mock data only. Nothing you say is stored.</span>
          <a href="/lab.html">Speech lab</a>
        </footer>
      </div>

      {/* Hidden on screen; the only thing on the page when printing. */}
      {form && ['review', 'printed'].includes(state.phase) && (
        <PrintedForm form={form} values={state.values} startedAt={state.startedAt} />
      )}
    </>
  );
}

/** "रुको": one big button to carry on, nothing else on screen. */
function Paused({ state, dispatch }) {
  return (
    <section className="panel prompt-screen">
      <Say text={state.prompt} lang={state.lang} className="prompt-screen__text" />
      <button type="button" className="btn btn--huge" onClick={() => dispatch({ type: 'RESUME' })} autoFocus>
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
