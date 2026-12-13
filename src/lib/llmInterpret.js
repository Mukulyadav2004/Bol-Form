// Asking the LLM what an answer means (/api/llm), and checking what it says before anything uses it.
// The LLM only interprets; our rules validate and decide. checkReply() turns an accepted reply into an answer the
// rules read like any other ("option:voter", "महीने का 12000", "गांव बलेवा शहर गुरुग्राम"), so the validators,
// the period and bracket rules, transliteration and the read-back all still run on it.
// interpret() uses fetch (injectable for tests); everything else here is pure.

import { llmKind, HANDOFF_REASONS, PERIODS } from './llmPrompt.js';
import { wordKeys } from './text.js';
import { numberWordsToDigits, parseAmountRange } from './numbers.js';

export const LLM_TIMEOUT_MS = 3000;
export const LLM_ENDPOINT = '/api/llm';

/** The options of a choice field, as sent to the LLM: { id, label } with both languages in the label. */
export function optionsOf(field) {
  return (field?.choices || []).map((c) => ({ id: c.id, label: [c.label_hi, c.label_en].filter(Boolean).join(' / ') }));
}

/**
 * Ask /api/llm. Resolves to { status, ...reply, ms } or { status: 'error', error, ms } (never throws): a timeout
 * (3000 ms), a network error, a non-200 answer or JSON that isn't a reply are all errors, and the caller then
 * uses the rules as if the LLM weren't there.
 */
export async function interpret({ field, question = '', transcript, options = optionsOf(field), signal, fetchImpl, endpoint = LLM_ENDPOINT, timeoutMs = LLM_TIMEOUT_MS, now = () => Date.now() }) {
  fetchImpl ??= globalThis.fetch;
  endpoint ??= LLM_ENDPOINT;
  timeoutMs ??= LLM_TIMEOUT_MS;
  const t0 = now();
  const kind = llmKind(field);
  if (!kind || !fetchImpl) return { status: 'error', error: 'no_llm', ms: 0 };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  const onAbort = () => controller.abort(signal.reason);
  signal?.addEventListener?.('abort', onAbort, { once: true });
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fieldId: field.id, kind, question, transcript, options }),
      signal: controller.signal,
    });
    if (!response.ok) return { status: 'error', error: `http_${response.status}`, ms: now() - t0 };
    const reply = await response.json();
    if (!reply || typeof reply !== 'object' || !['ok', 'handoff', 'ambiguous'].includes(reply.status)) {
      return { status: 'error', error: 'invalid_json', ms: now() - t0, raw: reply };
    }
    return { ...reply, ms: now() - t0 };
  } catch (error) {
    const timedOut = controller.signal.aborted && !signal?.aborted;
    return { status: 'error', error: timedOut ? 'timeout' : signal?.aborted ? 'cancelled' : 'network', ms: now() - t0 };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

/** Is the LLM there? GET /api/llm answers { ok: true } only when a key (or a local model) is set up. */
export async function llmAvailable({ fetchImpl = globalThis.fetch, endpoint = LLM_ENDPOINT, timeoutMs = 2500 } = {}) {
  if (!fetchImpl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(endpoint, { method: 'GET', signal: controller.signal });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** One tiny request on page load, so the first real answer doesn't pay for a cold start. Errors are ignored. */
export function warmUp({ fetchImpl = globalThis.fetch, endpoint = LLM_ENDPOINT } = {}) {
  if (!fetchImpl) return Promise.resolve(false);
  return fetchImpl(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ warmup: true }) })
    .then((r) => r.ok)
    .catch(() => false);
}

// ---------------------------------------------------------------------------------------------------------
// Checking a reply. Every rejection has a reason, shown in the Inspector.

const keysOf = (text) => wordKeys(String(text ?? ''));
const digitsOf = (text) => String(numberWordsToDigits(String(text ?? ''))).replace(/\D/g, '');

/** Do the evidence words appear in the transcript, in order and next to each other (spelling-insensitive)? */
export function evidenceFound(evidence, transcript) {
  const e = keysOf(evidence);
  const t = keysOf(transcript);
  if (!e.length) return false;
  for (let i = 0; i + e.length <= t.length; i++) if (e.every((k, j) => t[i + j] === k)) return true;
  return false;
}

/** Every word of a free-text value was said (spelling-insensitive), and every digit in it was said too. */
function wordsSaid(value, transcript) {
  const said = new Set(keysOf(transcript));
  const words = keysOf(value).filter((k) => !/^\d+$/.test(k));
  if (!words.every((k) => said.has(k))) return false;
  const digits = String(value).replace(/\D/g, '');
  return !digits || digitsOf(transcript).includes(digits);
}

const near = (a, b) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.01);
const isAmount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e10;
const PERIOD_WORDS = { year: 'साल का', month: 'महीने का', day: 'रोज़ का', unknown: '' };

/**
 * { ok: true, alternatives: [text the rules read] } or { ok: true, handoff: reason } or { ok: false, reason }.
 * (a) the evidence must be in the transcript; (b) an option must be one of the field's; free text may use only
 * words and digits the person said; (c) income becomes a phrase the period and bracket rules read again.
 * The validators (pickValid) are the last check, in the router.
 */
export function checkReply(reply, { field, transcript }) {
  if (!reply || typeof reply !== 'object') return { ok: false, reason: 'invalid_json' };
  if (reply.status === 'handoff') {
    return HANDOFF_REASONS.includes(reply.reason) ? { ok: true, handoff: reply.reason } : { ok: false, reason: 'bad_handoff_reason' };
  }
  if (reply.status === 'ambiguous') return { ok: false, reason: 'ambiguous' };
  if (reply.status !== 'ok') return { ok: false, reason: 'invalid_json' };
  if (!evidenceFound(reply.evidence, transcript)) return { ok: false, reason: 'evidence_not_in_transcript' };

  const kind = llmKind(field);
  const ids = new Set((field.choices || []).map((c) => c.id));
  const { value } = reply;
  switch (kind) {
    case 'choice':
      if (typeof value !== 'string' || !ids.has(value)) return { ok: false, reason: 'not_an_option' };
      return { ok: true, alternatives: [`option:${value}`] };
    case 'multi': {
      const list = Array.isArray(value) ? [...new Set(value)] : typeof value === 'string' ? [value] : [];
      if (!list.length || !list.every((id) => ids.has(id))) return { ok: false, reason: 'not_an_option' };
      return { ok: true, alternatives: [list.length === 1 ? `option:${list[0]}` : `options:${list.join(',')}`] };
    }
    case 'yesno':
      if (value === 'yes') return { ok: true, alternatives: ['हाँ'] };
      if (value === 'no') return { ok: true, alternatives: ['नहीं'] };
      return { ok: false, reason: 'not_an_option' };
    case 'change':
      if (value === 'yes') return { ok: true, alternatives: ['हाँ, पता बदला है'] };
      if (value === 'no') return { ok: true, alternatives: ['नहीं, कुछ नहीं बदला'] };
      if (value === 'mobile') return { ok: true, alternatives: ['सिर्फ़ मोबाइल नंबर बदला है'] };
      return { ok: false, reason: 'not_an_option' };
    case 'income': {
      const range = reply.is_range === true;
      const [min, max] = range ? [reply.min, reply.max] : [reply.amount, reply.amount];
      if (!isAmount(min) || !isAmount(max) || min > max || max === 0) return { ok: false, reason: 'bad_amount' };
      // Never invented: when our own reader understands the evidence, the numbers must agree with it.
      const ours = parseAmountRange(reply.evidence);
      if (ours && !(near(ours.min, min) && near(ours.max, max))) {
        return { ok: false, reason: 'amount_not_said' };
      }
      const period = PERIODS.includes(reply.period) ? reply.period : 'unknown';
      const amount = range ? `${Math.round(min)} से ${Math.round(max)}` : `${Math.round(min)}`;
      const phrase = period === 'unknown' ? amount : period === 'year' ? `${amount} ${PERIOD_WORDS.year}` : `${PERIOD_WORDS[period]} ${amount}`;
      return { ok: true, alternatives: [phrase] };
    }
    default: {
      if (typeof value !== 'string' || !value.trim() || value.length > 160) return { ok: false, reason: 'bad_value' };
      if (!['date'].includes(kind) && !wordsSaid(value, transcript)) return { ok: false, reason: 'words_not_said' };
      if (kind === 'place' && field.type === 'address_part' && value.includes(',')) {
        // "बलेवा, गुरुग्राम": the village and then the town/city, said back the way the address reader keeps both.
        const [village, ...rest] = value.split(',').map((s) => s.trim()).filter(Boolean);
        return { ok: true, alternatives: [rest.length ? `गांव ${village} शहर ${rest.join(' ')}` : village] };
      }
      return { ok: true, alternatives: [value.trim()] };
    }
  }
}

/** The p50 and p95 of a list of millisecond timings (nearest rank), or null when there are none. */
export function percentiles(list) {
  const sorted = list.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
  return { n: sorted.length, p50: Math.round(at(50)), p95: Math.round(at(95)) };
}
