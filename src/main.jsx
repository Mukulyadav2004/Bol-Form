import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted Devanagari font: Hindi must render even on machines with no Hindi font installed (no CDN).
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/700.css';
import './styles/app.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
