import { useEffect, useReducer, useState } from 'react';
import StartScreen from './components/StartScreen.jsx';
import PromptScreen from './components/PromptScreen.jsx';
import FieldScreen from './components/FieldScreen.jsx';
import FormPreview from './components/FormPreview.jsx';
import Say from './components/Say.jsx';
import StatusLine from './components/StatusLine.jsx';
import { FORMS } from './forms/index.js';
import { initialState, reduce, currentForm } from './engine/flow.js';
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
  const form = currentForm(state);

  let screen;
  switch (state.phase) {
    case 'idle':
      screen = <StartScreen onStart={start} />;
      break;
    case 'language':
    case 'consent':
    case 'choose_form':
      screen = <PromptScreen state={state} status={status} />;
      break;
    case 'field':
      screen = <FieldScreen state={state} status={status} dispatch={dispatch} />;
      break;
    case 'review':
      screen = (
        <div className="review">
          <section className="panel">
            <Say text={state.prompt} lang={state.lang} />
            <StatusLine status={status} lang={state.lang} />
          </section>
          <FormPreview form={form} values={state.values} startedAt={state.startedAt} lang={state.lang} />
        </div>
      );
      break;
    default:
      screen = null;
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="topbar__bank">Demo Bank</span>
        <span className="topbar__app">
          Bol-Form · <span lang="hi">बोल-फ़ॉर्म</span>
        </span>
      </header>

      <main className={`app__main app__main--${state.phase}`}>{screen}</main>

      <footer className="footer">
        <span lang="en">Mock data only. Nothing you say is stored.</span>
        <a href="/lab.html">Speech lab</a>
      </footer>
    </div>
  );
}
