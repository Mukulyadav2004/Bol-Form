// "बोल रहा हूँ… / सुन रहा हूँ…" plus the live transcript (PROJECT_CONTEXT §8). No mic-level meter: an
// AudioContext next to recognition can block the mic on Android (T8).
const LABELS = {
  speaking: { icon: '🔊', hi: 'बोल रहा हूँ…', en: 'Speaking…' },
  preparing: { icon: '⏳', hi: 'माइक चालू हो रहा है…', en: 'Opening the mic…' },
  // Only once the mic really captures (onaudiostart): words said before that would be lost.
  listening: { icon: '🎤', hi: 'अब बोलिए…', en: 'Speak now…' },
};

export default function StatusLine({ status, lang = 'hi' }) {
  const label = LABELS[status.mode];
  return (
    <div className={`status status--${status.mode}`} role="status" aria-live="polite">
      {label && (
        <span className="status__label">
          <span className="status__icon" aria-hidden="true">
            {label.icon}
          </span>
          <span lang={lang}>{label[lang === 'en' ? 'en' : 'hi']}</span>
        </span>
      )}
      {status.mode === 'listening' && status.interim && (
        <span className="status__interim" lang="hi">
          {status.interim}
        </span>
      )}
    </div>
  );
}
