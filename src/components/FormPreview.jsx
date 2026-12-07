import { displayText, isAskable, isActive } from '../forms/index.js';

// The form as it fills up, current field in yellow (PROJECT_CONTEXT §8). Values are what will be printed:
// BLOCK CAPITALS and digits. With onEdit, each answered field can be tapped to change it.
export default function FormPreview({ form, values, startedAt, currentId = null, onEdit = null, lang = 'hi' }) {
  return (
    <section className="panel preview" aria-label={lang === 'en' ? form.title_en : form.title_hi}>
      <h2 className="preview__title">
        <span lang="hi">{form.title_hi}</span>
        <span lang="en">{form.title_en}</span>
      </h2>
      <ol className="preview__rows">
        {form.fields.filter((field) => field.screen !== false && isActive(field, values)).map((field) => {
          const text = displayText(field, values, startedAt);
          const skipped = values[field.id]?.via === 'skip';
          const current = field.id === currentId;
          const editable = Boolean(onEdit) && isAskable(field) && field.id in values && !current;
          const Row = editable ? 'button' : 'div';
          return (
            <li key={field.id}>
              <Row
                type={editable ? 'button' : undefined}
                className={`preview__row${current ? ' preview__row--current' : ''}${editable ? ' preview__row--edit' : ''}`}
                aria-current={current ? 'step' : undefined}
                onClick={editable ? () => onEdit(field.id) : undefined}
              >
                <span className="preview__label">
                  <span lang="hi">{field.label_hi}</span>
                  <span lang="en">{field.label_en}</span>
                </span>
                <span className={`preview__value${text ? '' : ' preview__value--empty'}`}>
                  {text || (skipped ? '—' : ' ')}
                </span>
                {editable && (
                  <span className="preview__edit" aria-hidden="true">
                    ✏️
                  </span>
                )}
              </Row>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
