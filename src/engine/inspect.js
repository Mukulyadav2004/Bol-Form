// Pipeline Inspector (?inspect=1, Ctrl+I): what happened to one answer, step by step, for the demo drawer.
// Read-only: it runs the same pure functions on a copy (the flow reducer included) and never changes what the
// app does. The answer the app acts on is the real dispatch, not this. Everything shown is scrubbed first
// (src/lib/privacy.js): a spoken PAN, OTP or account number is never displayed, here or anywhere.

import { reduce, currentField, currentForm, validateOptions, readBackOf, MAX_ATTEMPTS } from './flow.js';
import { scrubSensitive, withoutScrubbed } from '../lib/privacy.js';
import { cleanFreeText, numberCorrection } from '../lib/cleanup.js';
import { parseAmountRange } from '../lib/numbers.js';
import { matchCommand } from '../lib/commands.js';
import { pickValid, explainError, periodOf } from '../lib/validators.js';
import { askableFields } from '../forms/index.js';
import { wordKeys } from '../lib/text.js';

export const VERDICTS = ['ACCEPT', 'RE-ASK', 'CLARIFY', 'HANDOFF', 'BLOCKED_ID'];

const FREE_TEXT = { name: 'name', text: 'text', address: 'address', address_part: 'address' };
const NUMERIC = new Set(['amount', 'band', 'months', 'mobile', 'pin', 'date']);

/** Words of `raw` that `kept` left out, in order (by spelling-insensitive key). */
function removedWords(raw, kept) {
  const keep = wordKeys(kept);
  const out = [];
  let j = 0;
  for (const word of String(raw).split(/\s+/).filter(Boolean)) {
    const [key] = wordKeys(word);
    if (key !== undefined && keep[j] === key) j++;
    else if (key !== undefined) out.push(word.replace(/[,।॥;.…?!]+$/u, ''));
  }
  return out;
}

/** What the extractor noticed in the answer: removed filler, a correction, a range, a period. */
function detections(field, text) {
  if (!field) return {};
  const kind = FREE_TEXT[field.type];
  if (kind) {
    const kept = cleanFreeText(text, { kind, someoneElse: field.someone_else === true });
    return { cleaned: kept, removed: removedWords(text, kept) };
  }
  if (!NUMERIC.has(field.type)) return {};
  const corrected = numberCorrection(text, { restate: field.type === 'band' || field.type === 'amount' });
  const out = {};
  if (corrected.negatedOnly) out.correction = 'only says what it is not ("X नहीं")';
  else if (corrected.text !== text) out.correction = `kept "${corrected.text}"`;
  if (field.type === 'band' || field.type === 'amount' || field.type === 'months') {
    const range = parseAmountRange(corrected.text);
    if (range?.range) out.range = `${range.min} – ${range.max}`;
  }
  if (field.type === 'band') out.period = periodOf(text) ?? 'none said';
  return out;
}

function verdictOf(before, after, { blocked, command }) {
  if (blocked) return 'BLOCKED_ID';
  if (command === 'help') return 'HANDOFF';
  if (after.clarify && after.clarify !== before.clarify) return 'CLARIFY';
  if (after.typedOpen && !before.typedOpen && after.turn?.listen === false) return 'HANDOFF';
  if (after.attempts >= MAX_ATTEMPTS && after.attempts !== before.attempts) return 'HANDOFF';
  if (after.step === 'confirm' && after.pending && after.pending !== before.pending) return 'ACCEPT';
  if (after.values !== before.values && Object.keys(after.values).length >= Object.keys(before.values).length && after.phase !== 'idle') return 'ACCEPT';
  if (after.phase !== before.phase && !command) return 'ACCEPT';
  return 'RE-ASK';
}

/**
 * One row of the inspector for an action about to be dispatched. `now` is a millisecond clock
 * (performance.now in the app); `ms` is the measured time the flow engine took for this answer.
 */
export function inspectAction(state, action, { now = () => Date.now() } = {}) {
  const at = action.at ?? Date.now();
  if (action.type === 'RECOG_ERROR') {
    return { at, kind: 'error', phase: state.phase, fieldId: state.fieldId, error: action.error?.code ?? 'unknown', verdict: action.error?.retry ? 'RE-ASK' : 'HANDOFF' };
  }
  const llm = llmTags(action);
  // The LLM said to hand over to the staff ("कार्ड में देख लो", a taboo number): no answer row, a handoff row.
  if (action.type === 'COMMAND' && action.tier === 2) {
    return { at, kind: 'answer', via: 'llm', phase: state.phase, step: state.step, fieldId: state.fieldId, fieldType: null, raw: '', alternatives: [], blocked: false, command: 'help', validator: null, printed: null, verdict: 'HANDOFF', ms: 0, ...llm };
  }
  if (action.type !== 'ANSWER') return null;

  const t0 = now();
  const after = reduce(state, action);
  const ms = now() - t0;

  const field = state.phase === 'field' ? currentField(state) : null;
  const scrubbed = (action.alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean).map((a) => (action.via === 'keypad' ? { text: '•'.repeat(a.length), found: false } : scrubSensitive(a)));
  const blocked = scrubbed.some((s) => s.found);
  const alternatives = scrubbed.map((s) => s.text);
  const usable = scrubbed.map((s) => withoutScrubbed(s.text)).filter(Boolean);
  const first = usable[0] ?? '';
  // What was really heard, when the LLM's reading replaced it ("option:voter" for "…हाँ वोटर आईडी है").
  const heard = action.heardAs ? scrubSensitive(action.heardAs).text : null;
  const fields = state.phase === 'field' ? askableFields(currentForm(state), state.values) : [];
  const command = action.via === 'keypad' ? null : matchCommand(first, { fields })?.type ?? null;

  let validator = null;
  if (field && !command && action.via !== 'keypad' && usable.length) {
    if (state.step === 'confirm') {
      validator = { readBack: readBackOf(usable) ?? 'no yes/no words' };
    } else {
      const result = pickValid(field, usable, validateOptions(state));
      validator = result.ok
        ? { ok: true, value: result.value, display: result.display, alternative: result.index + 1 }
        : { ok: false, code: result.error.code, message: explainError(result.error, 'hi') };
    }
  }

  return {
    at,
    kind: 'answer',
    via: action.via || 'voice',
    phase: state.phase,
    step: state.step,
    fieldId: field?.id ?? null,
    fieldType: field?.type ?? null,
    raw: heard ?? alternatives[0] ?? '',
    alternatives: heard ? [heard] : alternatives,
    llmReading: heard ? alternatives[0] : null,
    blocked,
    command,
    ...detections(state.step === 'confirm' ? null : field, heard ?? first),
    validator,
    printed: validator?.ok ? validator.display : null,
    verdict: verdictOf(state, after, { blocked, command }),
    ms: Math.round(ms * 100) / 100,
    ...llm,
  };
}

/** The LLM step's tags on an action (src/engine/llmRoute.js): tier 1 rules, tier 2 the LLM's reading was used. */
function llmTags(action) {
  if (!action.llmVerdict) return { tier: action.tier ?? 1, llm: null };
  return { tier: action.tier ?? 1, llm: { ms: action.llmMs ?? 0, reason: action.llmReason ?? null, verdict: action.llmVerdict, evidence: action.llmEvidence ?? null, raw: action.llmRaw ? scrubSensitive(action.llmRaw).text : null } };
}
