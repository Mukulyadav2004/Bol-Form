import FormPreview from './FormPreview.jsx';
import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';
import { currentForm } from '../engine/flow.js';
import { printPages } from '../print/layout.js';

// REVIEW (PROJECT_CONTEXT §6.7): the whole form in capitals, every field tappable to change it, and a
// banner asking staff to check name spellings, because a user who can't read can confirm how a name sounds,
// not how it is spelled (§5).
export default function ReviewScreen({ state, status, dispatch, children }) {
  const form = currentForm(state);
  // Values too long for their boxes are printed on a line (never cut); staff should check them (layout.js).
  const { overflow } = printPages(form, state.values, state.startedAt);
  return (
    <div className="review">
      <FormPreview
        form={form}
        values={state.values}
        startedAt={state.startedAt}
        lang={state.lang}
        onEdit={(fieldId) => dispatch({ type: 'EDIT', fieldId })}
      />
      <section className="panel review__side">
        {state.notice && <Say text={state.notice} lang={state.lang} className="notice" />}
        <Say text={{ hi: 'फ़ॉर्म जाँचिए', en: 'Please check the form' }} lang={state.lang} as="h1" className="question__text" />
        <p className="staff-banner" role="note">
          <span className="staff-banner__icon" aria-hidden="true">
            👀
          </span>
          <span>
            <span lang="hi">नाम की स्पेलिंग स्टाफ़ या किसी साथी से जँचवा लें।</span>
            <span lang="en">Ask staff to check the spelling of names.</span>
          </span>
        </p>
        {overflow.length > 0 && (
          <div className="staff-banner staff-banner--overflow" role="note">
            <span className="staff-banner__icon" aria-hidden="true">
              📏
            </span>
            <span>
              <span lang="hi">स्टाफ़ के लिए: कुछ जवाब अपने खानों से लंबे हैं, फ़ॉर्म पर पूरी लाइन में छपेंगे।</span>
              <span lang="en">
                For staff: {overflow.map((o) => `${o.label_en} (${o.text.length} letters, ${o.boxes} boxes)`).join('; ')}
                {' '}is printed in full on a line instead of in boxes. Please check it before the form is signed.
              </span>
            </span>
          </div>
        )}
        {state.trap.length > 0 && (
          <p className="trap-log" lang="en">
            Read-back check (?trap): {state.trapLog.length === 0
              ? 'no wrong read-back answered yet.'
              : state.trapLog.map((t) => `${t.field}: "${t.shown}" → ${t.said === 'yes' ? 'हाँ, missed' : 'caught'}`).join(' · ')}
          </p>
        )}
        <Say text={{ hi: 'बदलने के लिए किसी भी हिस्से पर दबाइए।', en: 'Tap any part of the form to change it.' }} lang={state.lang} className="review__hint" />
        <StatusLine status={status} lang={state.lang} />
        {children}
      </section>
    </div>
  );
}
