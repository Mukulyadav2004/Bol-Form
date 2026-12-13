// Drives the whole Re-KYC form through the real reducer, the way the Inspector's typed transcript does
// (an ANSWER with via 'voice', like a Chrome result). Shared by the end-to-end test and the LLM tests.
import { initialState, reduce, currentField } from '../engine/flow.js';
import { FORMS, getForm, usesKeypad } from '../forms/index.js';
import { printRows, assertPrintable } from '../print/layout.js';

export const NOW = new Date(2026, 11, 12, 10, 0).getTime();

// What the person says (or taps on the keypad) for each question, by field id.
export const ANSWERS = {
  customer_id: { keypad: '12345678' },
  name: 'रामप्रसाद वर्मा',
  relative_name: 'श्याम लाल वर्मा',
  relation: 'बेटा',
  dob: '15 अगस्त 1958',
  gender: 'पुरुष',
  has_pan: 'नहीं',
  id_doc: 'भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है',
  occupation: 'रिटायर',
  source_funds: 'पेंशन',
  income: '1 लाख से 1.25 लाख',
  residence: 'अपना',
  changed: 'हाँ पता बदला है',
  p_house: 'मकान नंबर 12',
  p_gali: 'नहीं है',
  p_landmark: 'मंदिर के पास',
  p_city: 'मेरा गांव बलेवा है और शहर गुरुग्राम है',
  p_pin: '122001',
  p_state: 'हरियाणा',
  mobile: '98765 43210',
  same_address: 'हाँ',
  place: 'मेरा गांव बलेवा है',
};

/** Fill the whole form; returns { state, log } with one line per turn. */
export function runRekyc(answers = ANSWERS, { maxTurns = 200 } = {}) {
  const log = [];
  let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true });
  const say = (text) => {
    log.push(`${state.phase}${state.fieldId ? `:${state.fieldId}` : ''}${state.step === 'confirm' ? ' (confirm)' : ''}  <- ${text}`);
    state = reduce(state, { type: 'ANSWER', alternatives: [text], via: 'voice' });
  };
  for (let turn = 0; turn < maxTurns && !['review', 'printed', 'idle'].includes(state.phase); turn++) {
    if (state.phase === 'language') say('हिंदी');
    else if (state.phase === 'consent') say('हाँ');
    else if (state.phase === 'choose_form') say('री केवाईसी');
    else if (state.step === 'confirm') say('हाँ');
    else {
      const field = currentField(state);
      const answer = answers[field.id];
      if (answer === undefined) throw new Error(`No answer for field ${field.id}; log:\n${log.join('\n')}`);
      if (usesKeypad(field)) {
        log.push(`field:${field.id}  <- keypad ${answer.keypad}`);
        state = reduce(state, { type: 'ANSWER', alternatives: [answer.keypad], via: 'keypad' });
      } else say(answer);
      if (state.phase === 'field' && state.fieldId === field.id && state.step === 'ask') {
        throw new Error(`${field.id} was asked again (${state.notice?.hi}); log:\n${log.join('\n')}`);
      }
    }
  }
  return { state, log };
}

/** The printed cells as { id: text } (boxes joined back into text), plus the ticked options of tick cells. */
export function printedValues(state) {
  const rows = printRows(getForm(FORMS, 'rekyc'), state.values, NOW);
  assertPrintable(rows);
  const out = {};
  for (const cell of rows.flat()) {
    if (cell.style === 'text') continue;
    if (cell.options) out[cell.id] = cell.options.filter((o) => o.ticked).map((o) => o.label).join(' + ');
    else out[cell.id] = cell.text;
  }
  return out;
}

/** The state at a Re-KYC question's ask step, reached with the owner's answers. */
export function stateAt(fieldId, answers = ANSWERS) {
  let state = reduce(initialState({ forms: FORMS }), { type: 'START', now: NOW, canListen: true });
  for (let turn = 0; turn < 200; turn++) {
    if (state.phase === 'field' && state.fieldId === fieldId && state.step === 'ask') return state;
    const field = state.phase === 'field' ? currentField(state) : null;
    let text;
    if (state.phase === 'language') text = 'हिंदी';
    else if (state.phase === 'consent') text = 'हाँ';
    else if (state.phase === 'choose_form') text = 'री केवाईसी';
    else if (state.step === 'confirm') text = 'हाँ';
    else if (usesKeypad(field)) {
      state = reduce(state, { type: 'ANSWER', alternatives: [answers[field.id].keypad], via: 'keypad' });
      continue;
    } else text = answers[field.id];
    state = reduce(state, { type: 'ANSWER', alternatives: [text], via: 'voice' });
  }
  throw new Error(`never reached ${fieldId}`);
}
