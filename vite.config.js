import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const page = (file) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  plugins: [react()],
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
});
