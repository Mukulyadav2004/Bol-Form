import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';

// One question per screen for the opening steps (language, consent, form choice).
export default function PromptScreen({ state, status, children }) {
  return (
    <section className="panel prompt-screen">
      <Say text={state.prompt} lang={state.lang} className="prompt-screen__text" />
      <StatusLine status={status} lang={state.lang} />
      {children}
    </section>
  );
}
