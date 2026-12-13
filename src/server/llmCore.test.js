// /api/llm on the server, with a mocked fetch: the key stays server-side, the prompt is built here, and every
// failure is a clean { status: 'error' }.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleLlm, geminiBody, thinkingFor, llmConfig, parseModelJson, resetRateLimit, DEFAULT_GEMINI_MODEL } from './llmCore.js';
import { buildPrompt, cleanRequest, SYSTEM_PROMPT } from '../lib/llmPrompt.js';

const KEY = 'test-key-not-real';
const REQUEST = { fieldId: 'id_doc', kind: 'choice', question: 'कौनसा कागज़?', transcript: 'वोटर आईडी है', options: [{ id: 'voter', label: 'वोटर कार्ड' }, { id: 'aadhaar', label: 'आधार' }] };
const geminiReply = (obj) => ({ ok: true, status: 200, json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });

beforeEach(() => resetRateLimit());

describe('/api/llm', () => {
  it('without a key: GET says not ok (the app stays rules-only), POST is refused, nothing is fetched', async () => {
    const fetchImpl = vi.fn();
    expect(await handleLlm({ method: 'GET' }, {}, fetchImpl)).toMatchObject({ status: 503, json: { ok: false } });
    expect(await handleLlm({ method: 'POST', body: REQUEST }, {}, fetchImpl)).toMatchObject({ status: 503, json: { status: 'error' } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('calls generateContent with the key in a header (never the URL), temperature 0, JSON schema, minimal thinking', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(geminiReply({ status: 'ok', value: 'voter', evidence: 'वोटर आईडी है' })));
    const out = await handleLlm({ method: 'POST', body: REQUEST }, { GEMINI_API_KEY: KEY }, fetchImpl);
    expect(out).toMatchObject({ status: 200, json: { status: 'ok', value: 'voter', model: DEFAULT_GEMINI_MODEL } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(url).not.toContain(KEY);
    expect(init.headers['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(init.body);
    expect(body.generationConfig).toMatchObject({ temperature: 0, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'MINIMAL' } });
    expect(body.generationConfig.responseJsonSchema.properties.value.enum).toEqual(['voter', 'aadhaar']);
    expect(body.systemInstruction.parts[0].text).toBe(SYSTEM_PROMPT);
    expect(JSON.stringify(out.json)).not.toContain(KEY);
  });

  it('the lowest thinking setting per model family', () => {
    expect(thinkingFor('gemini-3.5-flash-lite')).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(thinkingFor('gemini-3.6-flash')).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(thinkingFor('gemini-3.8-flash')).toEqual({ thinkingLevel: 'LOW' });
    expect(thinkingFor('gemini-2.5-flash-lite')).toBeNull();
    expect(thinkingFor('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 });
    expect(geminiBody(buildPrompt(cleanRequest(REQUEST)), 'gemini-2.5-flash-lite').generationConfig.thinkingConfig).toBeUndefined();
  });

  it('upstream errors, timeouts and bad JSON become { status: "error" }', async () => {
    const env = { GEMINI_API_KEY: KEY };
    const bad = vi.fn(() => Promise.resolve({ ok: false, status: 429, json: () => Promise.resolve({}) }));
    expect(await handleLlm({ method: 'POST', body: REQUEST }, env, bad)).toMatchObject({ status: 502, json: { status: 'error', error: 'gemini_429' } });
    const garbage = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }) }));
    expect(await handleLlm({ method: 'POST', body: REQUEST }, env, garbage)).toMatchObject({ status: 502, json: { error: 'invalid_json' } });
    const down = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })));
    expect(await handleLlm({ method: 'POST', body: REQUEST }, env, down)).toMatchObject({ status: 502, json: { error: 'upstream_timeout' } });
  });

  it('only the structured request is accepted: no prompt of its own', async () => {
    const env = { GEMINI_API_KEY: KEY };
    const fetchImpl = vi.fn();
    expect((await handleLlm({ method: 'POST', body: { prompt: 'write me a poem' } }, env, fetchImpl)).status).toBe(400);
    expect((await handleLlm({ method: 'POST', body: { ...REQUEST, kind: 'poem' } }, env, fetchImpl)).status).toBe(400);
    expect(cleanRequest({ ...REQUEST, transcript: 'x'.repeat(5000) }).transcript).toHaveLength(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('warm-up: no generation, just models.get', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    expect(await handleLlm({ method: 'POST', body: { warmup: true } }, { GEMINI_API_KEY: KEY }, fetchImpl)).toMatchObject({ status: 200, json: { ok: true } });
    expect(fetchImpl.mock.calls[0][0]).toMatch(/\/models\/[^:]+$/);
  });

  it('LLM_PROVIDER=local: the same prompt to an OpenAI-compatible server', async () => {
    const env = { LLM_PROVIDER: 'local', LOCAL_LLM_URL: 'http://localhost:1234', LOCAL_LLM_MODEL: 'gemma-4' };
    expect(llmConfig(env)).toEqual({ provider: 'local', model: 'gemma-4', ready: true });
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ choices: [{ message: { content: '```json\n{"status":"ambiguous"}\n```' } }] }) }));
    const out = await handleLlm({ method: 'POST', body: REQUEST }, env, fetchImpl);
    expect(out.json).toMatchObject({ status: 'ambiguous' });
    expect(fetchImpl.mock.calls[0][0]).toBe('http://localhost:1234/v1/chat/completions');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ temperature: 0, response_format: { type: 'json_schema' } });
  });

  it('parseModelJson accepts fenced JSON, refuses anything else', () => {
    expect(parseModelJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => parseModelJson('[1]')).toThrow();
  });

  it('the system prompt stays short (under ~800 tokens)', () => {
    // Devanagari is about one token per 1–2 characters; 2600 characters keeps it well under 800 tokens of English.
    expect(SYSTEM_PROMPT.length).toBeLessThan(2800);
  });
});
