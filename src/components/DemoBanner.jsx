import Say from './Say.jsx';

// While a demo runs: say plainly that the answers are scripted (they go through the real engine), show the
// caption for the moment being demonstrated, and offer a way out.
export default function DemoBanner({ demo, lang, onStop }) {
  return (
    <div className="demo-banner" role="status">
      <div className="demo-banner__text">
        <p className="demo-banner__title">
          <span aria-hidden="true">🎬 </span>
          <span lang="hi">डेमो: जवाब पहले से लिखे हैं, बाकी सब असली है।</span>{' '}
          <span lang="en" className="demo-banner__en">
            Demo: the answers are scripted; everything else is the real app.
          </span>
          {demo.index > 0 && (
            <span className="demo-banner__count">
              {' '}
              {demo.index} / {demo.total}
            </span>
          )}
        </p>
        {demo.note && <Say text={demo.note} lang={lang} className="demo-banner__note" />}
      </div>
      <button type="button" className="btn btn--secondary demo-banner__stop" onClick={onStop}>
        <span className="btn__text">
          <span lang="hi">डेमो रोकें</span>
          <span lang="en">Stop demo</span>
        </span>
      </button>
    </div>
  );
}
