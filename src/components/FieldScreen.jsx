import QuestionPanel from './QuestionPanel.jsx';
import { askableFields, usesKeypad } from '../forms/index.js';
import { currentField, currentForm } from '../engine/flow.js';

// Focus mode while filling a form: one question per screen, nothing else (PROJECT_CONTEXT §8). The whole
// form is shown only on the review screen, before printing. Three looks, all one column:
//   ask      the question, the mic status, the answer buttons
//   confirm  a card with the field's name, the answer very large, and "हाँ, सही है" / "नहीं, बदलो"
//   keypad   the keypad filling the screen (account number, customer ID, PAN)
export default function FieldScreen({ state, status, children }) {
  const form = currentForm(state);
  const field = currentField(state);
  const fields = askableFields(form, state.values); // only the questions this person gets (askIf)
  const look = state.step === 'confirm' && state.pending ? 'confirm' : usesKeypad(field) ? 'keypad' : 'ask';
  return (
    <div className={`focus focus--${look}`}>
      <QuestionPanel state={state} status={status} field={field} index={fields.indexOf(field) + 1} total={fields.length}>
        {children}
      </QuestionPanel>
    </div>
  );
}
