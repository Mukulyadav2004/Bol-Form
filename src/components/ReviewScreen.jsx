import FormPreview from './FormPreview.jsx';
import Say from './Say.jsx';
import StatusLine from './StatusLine.jsx';
import { currentForm } from '../engine/flow.js';

// REVIEW (PROJECT_CONTEXT §6.7): the whole form in capitals, every field tappable to change it, and a
// banner asking staff to check name spellings, because a user who can't read can confirm how a name sounds,
// not how it is spelled (§5).
export default function ReviewScreen({ state, status, dispatch, children }) {
  const form = currentForm(state);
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
        <Say text={{ hi: 'बदलने के लिए किसी भी हिस्से पर दबाइए।', en: 'Tap any part of the form to change it.' }} lang={state.lang} className="review__hint" />
        <StatusLine status={status} lang={state.lang} />
        {children}
      </section>
    </div>
  );
}
