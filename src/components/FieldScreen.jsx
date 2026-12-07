import FormPreview from './FormPreview.jsx';
import QuestionPanel from './QuestionPanel.jsx';
import { askableFields } from '../forms/index.js';
import { currentField, currentForm } from '../engine/flow.js';

// Two panels while filling a form: the form preview on the left, the question on the right (§8).
export default function FieldScreen({ state, status, dispatch, children }) {
  const form = currentForm(state);
  const field = currentField(state);
  const fields = askableFields(form, state.values); // only the questions this person gets (askIf)
  return (
    <div className="fill">
      <QuestionPanel state={state} status={status} field={field} index={fields.indexOf(field) + 1} total={fields.length}>
        {children}
      </QuestionPanel>
      <FormPreview
        form={form}
        values={state.values}
        startedAt={state.startedAt}
        currentId={field.id}
        lang={state.lang}
        onEdit={(fieldId) => dispatch({ type: 'EDIT', fieldId })}
      />
    </div>
  );
}
