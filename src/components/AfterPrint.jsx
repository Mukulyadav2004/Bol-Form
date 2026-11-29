import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';
import { P } from '../engine/flow.js';

// After printing (decision D): print again or start a new form. Everything is cleared after 60 s anyway,
// because the browser can't tell whether the print dialog printed or was cancelled.
export default function AfterPrint({ state, status, dispatch }) {
  return (
    <section className="panel prompt-screen after-print">
      <p className="after-print__icon" aria-hidden="true">
        ✅
      </p>
      <Say text={P.printed} lang={state.lang} as="h1" className="prompt-screen__text" />
      <StatusLine status={status} lang={state.lang} />
      <div className="actions__main">
        <button type="button" className="btn btn--primary" onClick={() => dispatch({ type: 'PRINT' })}>
          <span className="btn__icon" aria-hidden="true">
            🖨️
          </span>
          <span className="btn__text">
            <span lang="hi">प्रिंट दोबारा</span>
            <span lang="en">Print again</span>
          </span>
        </button>
        <button type="button" className="btn btn--primary" onClick={() => dispatch({ type: 'NEW_FORM' })}>
          <span className="btn__icon" aria-hidden="true">
            📝
          </span>
          <span className="btn__text">
            <span lang="hi">नया फ़ॉर्म</span>
            <span lang="en">New form</span>
          </span>
        </button>
      </div>
      <Say
        text={{ hi: 'आपकी जानकारी एक मिनट में अपने-आप मिटा दी जाएगी।', en: 'Your details are cleared automatically in one minute.' }}
        lang={state.lang}
        className="after-print__note"
      />
    </section>
  );
}
