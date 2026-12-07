import Say from './Say.jsx';
import { usesKeypad } from '../forms/index.js';
import StatusLine from './StatusLine.jsx';

// The right-hand panel while filling: progress, the question, why it is asked again, and in the confirm
// step the answer in large BLOCK CAPITALS (PROJECT_CONTEXT §8).
export default function QuestionPanel({ state, status, field, index, total, children }) {
  const { lang, step, pending, notice } = state;
  return (
    <section className="panel question">
      <div className="question__progress" aria-label={`Question ${index} of ${total}`}>
        <span>
          {index} / {total}
        </span>
        <span className="progress" aria-hidden="true">
          <span className="progress__done" style={{ width: `${Math.round((index / total) * 100)}%` }} />
        </span>
      </div>

      {step === 'confirm' && pending ? (
        <div className="question__confirm">
          {notice && <Say text={notice} lang={lang} className="notice" />}
          <Say text={{ hi: field.label_hi, en: field.label_en }} lang={lang} className="question__label" />
          <p className="answer-caps" lang="en">
            {pending.display}
          </p>
          {pending.speech && pending.text && pending.text !== pending.display && pending.via !== 'button' && (
            <p className="question__heard">
              <span lang="hi">{pending.via === 'typed' ? 'लिखा' : 'सुना'}:</span> <span lang="hi">{pending.text}</span>
            </p>
          )}
          <Say text={{ hi: 'सही है?', en: 'Is it right?' }} lang={lang} className="question__text" />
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
