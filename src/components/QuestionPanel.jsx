import Say from './Say.jsx';
import { usesKeypad } from '../forms/index.js';
import StatusLine from './StatusLine.jsx';

// The one panel of focus mode (FieldScreen): a small "प्रश्न X / N", then either the question in large text
// or, in the confirm step, a card with only the field's name and the answer in very large BLOCK CAPITALS.
// The yes/no buttons of the card are the answer buttons (AnswerButtons), passed in as children.
export default function QuestionPanel({ state, status, field, index, total, children }) {
  const { lang, step, pending, notice } = state;
  const en = lang === 'en';
  const confirming = step === 'confirm' && pending;
  return (
    <section className={`panel question${confirming ? ' question--confirm' : ''}`}>
      <div className="question__progress" aria-label={`Question ${index} of ${total}`}>
        <span lang={en ? 'en' : 'hi'}>{en ? `Question ${index} / ${total}` : `प्रश्न ${index} / ${total}`}</span>
        <span className="progress" aria-hidden="true">
          <span className="progress__done" style={{ width: `${Math.round((index / total) * 100)}%` }} />
        </span>
      </div>

      {confirming ? (
        <div className="question__confirm">
          {notice && <Say text={notice} lang={lang} className="notice" />}
          <p className="question__label" lang={en ? 'en' : 'hi'}>
            {en ? field.label_en : field.label_hi}
          </p>
          <p className="answer-caps" lang="en">
            {pending.display}
          </p>
        </div>
      ) : (
        <>
          {notice && <Say text={notice} lang={lang} className="notice" />}
          <Say text={{ hi: field.question_hi, en: field.question_en }} lang={lang} as="h1" className="question__text" />
          {notice && state.heard && !usesKeypad(field) && (
            <p className="question__heard">
              <span lang="hi">सुना:</span> <span lang="hi">{state.heard}</span>
            </p>
          )}
        </>
      )}

      <StatusLine status={status} lang={lang} />
      {children}
    </section>
  );
}
