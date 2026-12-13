// Lists the Gemini models this key can use, times each Flash / Flash-Lite one on a real Bol-Form request,
// and prints the fastest that answered correctly. The key comes from GEMINI_API_KEY (environment or .env.local).
//   node scripts/gemini-models.mjs            (3 timed calls per model, 4.5 s apart for free-tier limits)
import { loadEnv } from 'vite';
import { buildPrompt, cleanRequest } from '../src/lib/llmPrompt.js';
import { geminiBody, parseModelJson } from '../src/server/llmCore.js';

const env = { ...loadEnv('development', new URL('..', import.meta.url).pathname, ''), ...process.env };
const key = env.GEMINI_API_KEY;
if (!key) {
  console.error('GEMINI_API_KEY is not set (put it in .env.local, which is gitignored).');
  process.exit(1);
}
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const headers = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const models = [];
let page = '';
do {
  const res = await fetch(`${BASE}/models?pageSize=1000${page ? `&pageToken=${page}` : ''}`, { headers });
  if (!res.ok) throw new Error(`models.list: HTTP ${res.status}`);
  const data = await res.json();
  models.push(...(data.models || []));
  page = data.nextPageToken || '';
} while (page);

const usable = models.filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
console.log(`${usable.length} models with generateContent:\n  ${usable.join('\n  ')}\n`);
const flash = usable.filter((id) => /^gemini-[\d.]+-flash(-lite)?$/.test(id));
console.log(`Timing the stable Flash / Flash-Lite models: ${flash.join(', ')}\n`);

const request = cleanRequest({
  fieldId: 'id_doc',
  kind: 'choice',
  question: 'आपके पास पहचान का कौनसा कागज़ है?',
  transcript: 'भाई मेरे पास आधार कार्ड तो ना है, पैन कार्ड भी ना है, हाँ वोटर आईडी है',
  options: [
    { id: 'aadhaar', label: 'आधार' },
    { id: 'pan', label: 'पैन कार्ड' },
    { id: 'voter', label: 'वोटर आईडी' },
    { id: 'passport', label: 'पासपोर्ट' },
  ],
});
const results = [];
for (const model of flash) {
  const times = [];
  let answer = null;
  let error = null;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    try {
      const res = await fetch(`${BASE}/models/${model}:generateContent`, { method: 'POST', headers, body: JSON.stringify(geminiBody(buildPrompt(request), model, env)) });
      const data = await res.json();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${data.error?.message?.slice(0, 80) ?? ''}`);
      const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text).join('');
      answer = parseModelJson(text);
      times.push(Math.round(performance.now() - t0));
    } catch (e) {
      error = e.message;
      break;
    }
    await sleep(4500);
  }
  times.sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] : null;
  results.push({ model, median, times, correct: answer?.value === 'voter', answer, error });
  console.log(`${model.padEnd(28)} ${error ? `error: ${error}` : `median ${median} ms  [${times.join(', ')}]  -> ${JSON.stringify(answer)}`}`);
}
const best = results.filter((r) => r.correct && r.median).sort((a, b) => a.median - b.median)[0];
console.log(best ? `\nFastest correct: ${best.model} (${best.median} ms). Set GEMINI_MODEL=${best.model} or change DEFAULT_GEMINI_MODEL.` : '\nNo model answered correctly.');
