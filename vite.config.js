import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const page = (file) => fileURLToPath(new URL(file, import.meta.url));

/**
 * /api/llm on the dev and preview servers: the same handler as the Vercel function (src/server/llmCore.js), with
 * the key read from .env.local on the server side only. loadEnv with prefix '' reads every variable into this
 * object; only VITE_ variables ever reach the browser, and the key is never one. No key: GET answers
 * { ok: false } and the app runs rules-only, as it does in the Docker/nginx build (which has no /api at all).
 */
function llmApi(env) {
  const serve = (server) => {
    server.middlewares.use('/api/llm', async (req, res) => {
      let body = {};
      if (req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          body = null;
        }
      }
      const { handleLlm } = await import('./src/server/llmCore.js');
      const { status, json } = await handleLlm({ method: req.method, body }, { ...env, ...process.env });
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(json));
    });
  };
  return { name: 'bolform-llm-api', configureServer: serve, configurePreviewServer: serve };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // LLM_PROXY_TARGET=https://<preview>.vercel.app: send /api/llm to a deployed function instead of running it here.
  const proxyTarget = env.LLM_PROXY_TARGET || process.env.LLM_PROXY_TARGET;
  return {
    plugins: [react(), ...(proxyTarget ? [] : [llmApi(env)])],
    server: proxyTarget ? { proxy: { '/api/llm': { target: proxyTarget, changeOrigin: true } } } : {},
    build: {
      // Two pages: the app, and the speech lab used for the day-1 Chrome test (docs/TEST_NOTES.md).
      rolldownOptions: {
        input: { main: page('./index.html'), lab: page('./lab.html') },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.{js,jsx}', 'evals/**/*.test.js'],
    },
  };
});
