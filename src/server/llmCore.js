// Server side of /api/llm: the Gemini key lives only here (process.env.GEMINI_API_KEY, from .env.local or the
// Vercel project settings), never in the browser bundle and never in a VITE_ variable. Used by the Vercel function
// (api/llm.js), the Vite dev server (vite.config.js), the eval (evals/run.js --llm) and scripts/.
//
//   GET  /api/llm                 { ok, provider, model }: ok is false when no key (or local URL) is set up
//   POST /api/llm {warmup:true}   warms the function and the connection to the model (no tokens used)
//   POST /api/llm {fieldId, kind, question, transcript, options}
//                                 the model's reply (status ok / handoff / ambiguous), or { status: 'error' }
//
// The prompt is built here from those fields (src/lib/llmPrompt.js): the endpoint can't run a prompt of its own.
// LLM_PROVIDER=local sends the same prompt to an OpenAI-compatible server (LOCAL_LLM_URL, e.g. LM Studio or
// llama.cpp serving Gemma), with LOCAL_LLM_MODEL as the model name.

import { buildPrompt, cleanRequest } from '../lib/llmPrompt.js';

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
// Chosen with scripts/gemini-models.mjs (lists what the key can use and times each Flash / Flash-Lite model).
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const UPSTREAM_TIMEOUT_MS = 8000;

/** The settings in force, from an env object (process.env). Never returns the key itself. */
export function llmConfig(env = {}) {
  const provider = env.LLM_PROVIDER === 'local' ? 'local' : 'gemini';
  const model = provider === 'local' ? env.LOCAL_LLM_MODEL || 'local-model' : env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const ready = provider === 'local' ? Boolean(env.LOCAL_LLM_URL) : Boolean(env.GEMINI_API_KEY);
  return { provider, model, ready };
}

/**
 * The lowest thinking setting a model takes (Gemini API docs, Dec 2026): Gemini 3 and later take thinkingLevel,
 * MINIMAL where the model has it (3.8 Flash and Gemini 4 start at LOW); 2.5 models take a thinkingBudget, and
 * 2.5 Flash-Lite thinks only when asked, so it gets none. GEMINI_THINKING overrides the level.
 */
export function thinkingFor(model, env = {}) {
  if (env.GEMINI_THINKING) return { thinkingLevel: env.GEMINI_THINKING.toUpperCase() };
  if (/^gemini-2\.5-flash-lite/.test(model)) return null;
  if (/^gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  if (/^gemini-(3\.8|4)/.test(model)) return { thinkingLevel: 'LOW' };
  if (/^gemini-3/.test(model)) return { thinkingLevel: 'MINIMAL' };
  return null;
}

/** The generateContent request body for one prompt. */
export function geminiBody({ system, user, schema }, model, env = {}) {
  const thinking = thinkingFor(model, env);
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 300,
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
  };
}

async function withTimeout(fetchImpl, url, init, ms = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** The JSON object in a model's text (some servers wrap it in ```json fences). */
export function parseModelJson(text) {
  const trimmed = String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const value = JSON.parse(trimmed);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
  return value;
}

async function callGemini(prompt, config, env, fetchImpl) {
  const response = await withTimeout(fetchImpl, `${GEMINI}/models/${encodeURIComponent(config.model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify(geminiBody(prompt, config.model, env)),
  });
  if (!response.ok) throw new Error(`gemini_${response.status}`);
  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('');
  return parseModelJson(text);
}

async function callLocal(prompt, config, env, fetchImpl) {
  const base = String(env.LOCAL_LLM_URL).replace(/\/+$/, '');
  const url = /\/chat\/completions$/.test(base) ? base : `${base}/v1/chat/completions`;
  const response = await withTimeout(fetchImpl, url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      max_tokens: 300,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: prompt.schema } },
    }),
  });
  if (!response.ok) throw new Error(`local_${response.status}`);
  const data = await response.json();
  return parseModelJson(data?.choices?.[0]?.message?.content);
}

// A little protection for the key on a public preview: at most this many model calls a minute per instance.
const RATE = { perMinute: 40, calls: [] };
function rateLimited(now = Date.now()) {
  RATE.calls = RATE.calls.filter((t) => now - t < 60_000);
  if (RATE.calls.length >= RATE.perMinute) return true;
  RATE.calls.push(now);
  return false;
}

/**
 * One /api/llm request: { method, body } in, { status, json } out. Never throws, never echoes the key, and
 * never logs the transcript.
 */
export async function handleLlm({ method, body }, env = {}, fetchImpl = globalThis.fetch) {
  const config = llmConfig(env);
  const info = { provider: config.provider, model: config.model };
  if (method === 'GET') return { status: config.ready ? 200 : 503, json: { ok: config.ready, ...info } };
  if (method !== 'POST') return { status: 405, json: { status: 'error', error: 'method' } };
  if (!config.ready) return { status: 503, json: { status: 'error', error: 'not_configured' } };

  if (body?.warmup) {
    if (config.provider === 'gemini') {
      // models.get: opens the connection to the API without using any generation quota.
      await withTimeout(fetchImpl, `${GEMINI}/models/${encodeURIComponent(config.model)}`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } }, 3000).catch(() => null);
    }
    return { status: 200, json: { ok: true, ...info } };
  }

  let request;
  try {
    request = cleanRequest(body);
  } catch (error) {
    return { status: 400, json: { status: 'error', error: String(error.message || 'bad request') } };
  }
  if (rateLimited()) return { status: 429, json: { status: 'error', error: 'rate_limited' } };
  const prompt = buildPrompt(request);
  try {
    const reply = config.provider === 'local' ? await callLocal(prompt, config, env, fetchImpl) : await callGemini(prompt, config, env, fetchImpl);
    return { status: 200, json: { ...reply, model: config.model } };
  } catch (error) {
    const code = error?.name === 'AbortError' ? 'upstream_timeout' : error instanceof SyntaxError ? 'invalid_json' : String(error?.message || 'upstream').slice(0, 40);
    return { status: 502, json: { status: 'error', error: code } };
  }
}

/** Reset the per-instance rate limit (tests). */
export function resetRateLimit() {
  RATE.calls = [];
}
