import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';
import FormPreview from './FormPreview.jsx';
import { P, currentForm } from '../engine/flow.js';

// After printing (decision D): print again or start a new form. Everything is cleared after 60 s anyway,
// because the browser can't tell whether the print dialog printed or was cancelled.
// In a demo the print dialog is not opened by itself: the filled form is shown with a big Print button.

function NewFormButton({ dispatch }) {
  return (
    <button type="button" className="btn btn--primary" onClick={() => dispatch({ type: 'NEW_FORM' })}>
      <span className="btn__icon" aria-hidden="true">
        📝
      </span>
      <span className="btn__text">
        <span lang="hi">नया फ़ॉर्म</span>
        <span lang="en">New form</span>
      </span>
    </button>
  );
}

const CLEARED = {
  hi: 'आपकी जानकारी एक मिनट में अपने-आप मिटा दी जाएगी।',
  en: 'Your details are cleared automatically in one minute.',
};

export default function AfterPrint({ state, status, dispatch, demo = false, children = null }) {
  if (demo) {
    return (
      <div className="review">
        <FormPreview form={currentForm(state)} values={state.values} startedAt={state.startedAt} lang={state.lang} />
        <section className="panel review__side after-print">
          <p className="after-print__icon" aria-hidden="true">
            ✅
          </p>
          <Say text={{ hi: 'फ़ॉर्म भर गया।', en: 'The form is filled.' }} lang={state.lang} as="h1" className="question__text" />
          <Say
            text={{ hi: 'प्रिंट या PDF के लिए बटन दबाइए।', en: 'Press the button to print it or save it as a PDF.' }}
            lang={state.lang}
            className="review__hint"
          />
          <button type="button" className="btn btn--print btn--huge" onClick={() => window.print()} autoFocus>
            <span className="btn__icon" aria-hidden="true">
              🖨️
            </span>
            <span className="btn__text">
              <span lang="hi">प्रिंट करें</span>
              <span lang="en">Print</span>
            </span>
          </button>
          <NewFormButton dispatch={dispatch} />
          <Say text={CLEARED} lang={state.lang} className="after-print__note" />
        </section>
      </div>
    );
  }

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
        <NewFormButton dispatch={dispatch} />
      </div>
      <Say text={CLEARED} lang={state.lang} className="after-print__note" />
      {children}
    </section>
  );
}
