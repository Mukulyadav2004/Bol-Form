// Which answers the LLM may interpret, and what to dispatch after it has. Pure and synchronous: the runner does
// the waiting (src/engine/runner.js) and the flow engine never knows an LLM exists (flow.js is unchanged).
//
// Never the LLM: a spoken ID number (scrubbed), a universal command, the keypad, the read-back (yes/no to
// "सही है?"), a clarifying follow-up ("महीने का या साल का?"), and every phase that isn't a form question.
// LLM first: free text that is hard to read by rule (places, address parts, landmark), the address-change
// question, every choice (ID document, occupation, source of funds, residence, relation) and income.
// Rules first, the LLM only when the rules fail: names, dates, mobile, PIN, amounts, gender ("llm": "fallback"
// in the form) and plain yes/no questions.
// A field can say "llm": "first" | "fallback" | "off" in its form JSON to change this.

import { currentField, currentForm, validateOptions } from './flow.js';
import { askableFields, usesKeypad } from '../forms/index.js';
import { scrubSensitive } from '../lib/privacy.js';
import { matchCommand } from '../lib/commands.js';
import { pickValid } from '../lib/validators.js';
import { llmKind } from '../lib/llmPrompt.js';
import { checkReply, optionsOf, interpret } from '../lib/llmInterpret.js';

const FIRST_KINDS = new Set(['choice', 'multi', 'income', 'change', 'place', 'address', 'text']);

/** 'first' | 'fallback' | null: when this field may use the LLM at all. */
export function llmModeOf(field) {
  if (!field || usesKeypad(field) || !llmKind(field)) return null;
  if (field.llm === 'off') return null;
  if (field.llm === 'first' || field.llm === 'fallback') return field.llm;
  return FIRST_KINDS.has(llmKind(field)) ? 'first' : 'fallback';
}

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
  // Rules first: if they already understand the answer, the LLM isn't asked.
  const rules = mode === 'fallback' || field.type === 'address_part' ? pickValid(field, alternatives, validateOptions(state)) : null;
  if (mode === 'fallback' && rules.ok) return null;
  // A whole address said at one address question ("मकान 12, गांव बलेवा"): the rules fill every part from it;
  // the LLM would give only the part asked, so it isn't asked.
  if (rules?.ok && rules.entries && Object.keys(rules.entries).length > 1) return null;
  return {
    mode,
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
  const tags = (verdict, tier) => ({ tier, llmMs, llmRaw, llmVerdict: verdict, llmEvidence: typeof reply?.evidence === 'string' ? reply.evidence : null });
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
