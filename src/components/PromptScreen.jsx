import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';
import { openingQuestion } from '../engine/flow.js';

// One question per screen for the opening steps (language, consent, form choice), with why it is asked again.
export default function PromptScreen({ state, status, children }) {
  return (
    <section className="panel prompt-screen">
      {state.notice && <Say text={state.notice} lang={state.lang} className="notice" />}
      <Say text={openingQuestion(state) || state.prompt} lang={state.lang} className="prompt-screen__text" />
      <StatusLine status={status} lang={state.lang} />
      {children}
    </section>
  );
}
