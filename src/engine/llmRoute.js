// Which answers the LLM may interpret, and what to dispatch after it has. Pure and synchronous: the runner does
// the waiting (src/engine/runner.js) and the flow engine never knows an LLM exists (flow.js is unchanged).
//
// Never the LLM: a spoken ID number (scrubbed), a universal command, the keypad, the read-back (yes/no to
// "सही है?"), a clarifying follow-up ("महीने का या साल का?"), and every phase that isn't a form question.
// RULES FIRST on every field (latency: an LLM call costs 1-3 s). The LLM is asked only when the rules FAIL, or
// when they are UNSURE because the answer is the kind rules read worst (owner, 13 Dec):
//   free text (place, village/city, landmark, house/street): lead-in or filler words are left after cleanup, or
//     the answer (or the value) is longer than 4 words
//   a choice: 2+ options are mentioned, or there is a negation word (ना, नहीं, कोनी, नी)
//   income: 2+ numbers, a range word, a correction word (नहीं, सॉरी, मतलब) or a period word
//   the address-change question: anything but a plain yes or no
// A field can say "llm": "off" in its form JSON to never use the LLM.

import { currentField, currentForm, validateOptions } from './flow.js';
import { askableFields, usesKeypad } from '../forms/index.js';
import { scrubSensitive } from '../lib/privacy.js';
import { matchCommand, answerTokens, negatedOptions, classifyYesNo } from '../lib/commands.js';
import { amountRuns } from '../lib/numbers.js';
import { pickValid, periodOf } from '../lib/validators.js';
import { llmKind } from '../lib/llmPrompt.js';
import { checkReply, optionsOf, interpret } from '../lib/llmInterpret.js';

const NEGATION_WORDS = new Set(['ना', 'नहीं', 'नही', 'कोनी', 'नी', 'na', 'nahi', 'nahin', 'koni', 'ni']);
const CORRECTION_WORDS = new Set(['नहीं', 'नही', 'सॉरी', 'सारी', 'मतलब', 'sorry', 'matlab', 'nahi']);
const RANGE_WORDS = new Set(['से', 'या', 'to', 'or', 'se', 'ya', 'बीच', 'between']);
const FILLER_WORDS = new Set(['मेरा', 'मेरी', 'मेरे', 'गांव', 'गाँव', 'शहर', 'है', 'हैं', 'जी', 'नाम', 'mera', 'gaon', 'gav', 'shahar', 'sheher', 'hai', 'ji', 'naam', 'nam']);
const MAX_FREE_WORDS = 4;

/** 'first' | 'fallback' | null: kept for the forms' "llm" key and the tests; null = never the LLM for this field. */
export function llmModeOf(field) {
  if (!field || usesKeypad(field) || !llmKind(field)) return null;
  if (field.llm === 'off') return null;
  return field.llm === 'fallback' ? 'fallback' : 'first';
}

const wordsOf = (text) => String(text ?? '').split(/[\s,।.;!?]+/).filter(Boolean).map((w) => w.toLowerCase());

/** The text the rules made of a free-text answer (all parts, for an address part). */
function ruleTexts(result) {
  const parts = [result.display, ...Object.values(result.entries || {}).map((e) => (typeof e === 'string' ? e : e?.display ?? e?.value))];
  return parts.filter((p) => typeof p === 'string' && p);
}

/**
 * Why the rules are unsure about an answer they did understand, or null when they are sure.
 * Pure. `rules` is pickValid's result (ok), `text` the first alternative.
 */
export function unsureReason(field, rules, text) {
  const kind = llmKind(field);
  const words = wordsOf(text);
  if (kind === 'place' || kind === 'address' || kind === 'text') {
    const shown = ruleTexts(rules).flatMap(wordsOf);
    if (shown.some((w) => FILLER_WORDS.has(w))) return 'filler words left after cleanup';
    if (shown.length > MAX_FREE_WORDS || words.length > MAX_FREE_WORDS) return `longer than ${MAX_FREE_WORDS} words`;
    return null;
  }
  if (kind === 'choice' || kind === 'multi') {
    if (words.some((w) => NEGATION_WORDS.has(w))) return 'a negation word';
    const { mentioned } = negatedOptions(text, optionsForRules(field));
    if (mentioned.size >= 2) return '2+ options mentioned';
    return null;
  }
  if (kind === 'income') {
    if (amountRuns(text).length >= 2) return '2+ numbers';
    if (words.some((w) => RANGE_WORDS.has(w))) return 'a range word';
    if (words.some((w) => CORRECTION_WORDS.has(w))) return 'a correction word';
    if (periodOf(text)) return 'a period word';
    return null;
  }
  if (kind === 'change') {
    const plain = answerTokens(text).length <= 3 && classifyYesNo(text) !== null && (rules.value === 'yes' || rules.value === 'no');
    return plain ? null : 'not a plain yes or no';
  }
  return null;
}

const optionsForRules = (field) => field.choices || [];

/**
 * Should this action go to the LLM? null (dispatch it as it is) or { mode, field, question, transcript, options }.
 * Only an ANSWER said or typed at a form question's ask step.
 */
export function planLlm(state, action) {
  if (action?.type !== 'ANSWER' || action.via === 'keypad' || action.via === 'button') return null;
  if (state.phase !== 'field' || state.step !== 'ask' || state.paused || state.leaving) return null;
  const field = currentField(state);
  const mode = llmModeOf(field);
  if (!mode) return null;
  if (state.clarify && state.clarify.fieldId === state.fieldId) return null; // "महीने का या साल का?" and the like
  const alternatives = (action.alternatives || []).map((a) => String(a ?? '').trim()).filter(Boolean);
  if (!alternatives.length) return null;
  if (alternatives.some((a) => scrubSensitive(a).found)) return null; // a spoken ID number never leaves the device
  const fields = askableFields(currentForm(state), state.values);
  if (matchCommand(alternatives[0], { fields })) return null; // दोहराओ, पीछे, मदद, रुको…
  // Rules first, on every field: the LLM is asked only if they fail or are unsure.
  const rules = pickValid(field, alternatives, validateOptions(state));
  // A whole address said at one address question ("मकान 12, गांव बलेवा"): the rules fill every part from it;
  // the LLM would give only the part asked, so it isn't asked.
  if (rules.ok && rules.entries && Object.keys(rules.entries).length > 1) return null;
  const reason = rules.ok ? unsureReason(field, rules, alternatives[rules.index] ?? alternatives[0]) : 'rules failed';
  if (!reason) return null;
  return {
    mode,
    reason,
    field,
    question: state.lang === 'en' ? field.question_en : field.question_hi,
    transcript: alternatives[0],
    options: optionsOf(field),
  };
}

/**
 * What to dispatch once the LLM has answered (or failed). Returns { action, verdict }:
 *   validated: the reply passed checkReply and the validators: the answer goes on as the rules' reading of it
 *   handoff:   a staff handoff (the help command)
 *   rejected:<reason> / ambiguous / error:<reason>: the original answer, through the rules as before
 * Every action is tagged { tier: 1 | 2, llmMs, llmRaw, llmVerdict, llmEvidence } for the Inspector and the eval.
 */
export function applyLlmReply(state, action, plan, reply) {
  const llmMs = Math.round(reply?.ms ?? 0);
  const llmRaw = reply ? JSON.stringify(withoutMs(reply)) : null;
  const tags = (verdict, tier) => ({ tier, llmReason: plan.reason ?? null, llmMs, llmRaw, llmVerdict: verdict, llmEvidence: typeof reply?.evidence === 'string' ? reply.evidence : null });
  const rules = (verdict) => ({ action: { ...action, ...tags(verdict, 1) }, verdict });

  if (!reply || reply.status === 'error') return rules(`error:${reply?.error ?? 'none'}`);
  const checked = checkReply(reply, { field: plan.field, transcript: plan.transcript });
  if (!checked.ok) return rules(checked.reason === 'ambiguous' ? 'ambiguous' : `rejected:${checked.reason}`);
  if (checked.handoff) {
    return { action: { type: 'COMMAND', command: { type: 'help' }, at: action.at, ...tags(`handoff:${checked.handoff}`, 2) }, verdict: `handoff:${checked.handoff}` };
  }
  // The last check is ours: the rules must accept what the LLM read, exactly as if the person had said it.
  const result = pickValid(plan.field, checked.alternatives, validateOptions(state));
  if (!result.ok) {
    // A follow-up the rules ask for ("महीने का या साल का?") is still the rules' call: give them the original words.
    return rules(`rejected:validator_${result.error.code}`);
  }
  return {
    action: { ...action, alternatives: checked.alternatives, heardAs: plan.transcript, ...tags('validated', 2) },
    verdict: 'validated',
  };
}

function withoutMs(reply) {
  const { ms, ...rest } = reply; // eslint-disable-line no-unused-vars
  return rest;
}

/**
 * The whole LLM step for one answer: null when the LLM isn't used (dispatch the answer as it is), otherwise
 * { promise, cancel }: the promise always resolves to the action to dispatch (the LLM's checked reading, a
 * handoff, or the original answer when anything went wrong). `fetchImpl` and `timeoutMs` are for tests.
 */
export function llmStep(state, action, { fetchImpl, timeoutMs, endpoint } = {}) {
  const plan = planLlm(state, action);
  if (!plan) return null;
  const controller = new AbortController();
  const promise = interpret({ ...plan, signal: controller.signal, fetchImpl, timeoutMs, endpoint })
    .then((reply) => applyLlmReply(state, action, plan, reply).action)
    .catch(() => ({ ...action, tier: 1, llmVerdict: 'error:exception' }));
  return { promise, cancel: () => controller.abort() };
}
