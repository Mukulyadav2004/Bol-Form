// Vercel serverless function: POST/GET /api/llm. All the logic is in src/server/llmCore.js (shared with the Vite
// dev server and the eval). The key comes from the GEMINI_API_KEY environment variable of the Vercel project.
import { handleLlm } from '../src/server/llmCore.js';

export const config = { maxDuration: 10 };

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  let body = {};
  if (req.method === 'POST') {
    try {
      body = await readBody(req);
    } catch {
      body = null;
    }
  }
  const { status, json } = await handleLlm({ method: req.method, body }, process.env);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(json));
}
