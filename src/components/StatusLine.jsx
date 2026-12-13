// What the app is doing, as one big coloured pill (PROJECT_CONTEXT §8): a speaker with moving sound bars while
// it speaks, an hourglass while the mic opens, a pulsing red mic with "अब बोलिए" once it really listens, and the
// live transcript underneath. No mic-level meter: an AudioContext next to recognition can block the mic (T8).
const LABELS = {
  speaking: { icon: '🔊', hi: 'बोल रहा हूँ…', en: 'Speaking…' },
  preparing: { icon: '⏳', hi: 'माइक चालू हो रहा है…', en: 'Opening the mic…' },
  // Only once the mic really captures (onaudiostart): words said before that would be lost.
  listening: { icon: '🎤', hi: 'अब बोलिए…', en: 'Speak now…' },
  // Push-to-talk: the question is over, the mic opens while the button is held.
  hold: { icon: '✋', hi: 'बटन दबाकर रखें और बोलिए', en: 'Hold the button and speak' },
  // The LLM is reading the answer (mic off).
  thinking: { icon: '💭', hi: 'सोच रहा हूँ…', en: 'Thinking…' },
};

export default function StatusLine({ status, lang = 'hi' }) {
  const label = LABELS[status.mode];
  return (
    <div className={`status status--${status.mode}`} role="status" aria-live="polite">
      {label && (
        <span className="status__pill">
          <span className="status__icon" aria-hidden="true">
            {label.icon}
          </span>
          <span lang={lang}>{label[lang === 'en' ? 'en' : 'hi']}</span>
          {status.mode === 'speaking' && (
            <span className="status__bars" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          )}
        </span>
      )}
      {status.mode === 'listening' && status.interim && (
        <span className="status__interim" lang="hi">
          “{status.interim}”
        </span>
      )}
    </div>
  );
}
