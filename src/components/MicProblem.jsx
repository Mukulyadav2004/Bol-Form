import Say from './Say.jsx';

// Why the mic is off (blocked, no microphone, network, unsupported browser) and how to fix it, shown for as
// long as it is off. The question stays on screen above, and typing and buttons keep working; the 🎤 button
// tries the mic again.
export default function MicProblem({ error, lang }) {
  return (
    <div className="mic-problem" role="alert">
      <span className="mic-problem__icon" aria-hidden="true">
        🎙️
      </span>
      <div className="mic-problem__text">
        <Say text={error.message} lang={lang} className="mic-problem__message" />
        {error.fix && <Say text={error.fix} lang={lang} className="mic-problem__fix" />}
      </div>
    </div>
  );
}
