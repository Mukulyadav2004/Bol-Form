import { useState } from 'react';
import { browserFacts, checkBrowser } from '../lib/browser.js';

// "Use Chrome or Edge" (PROJECT_CONTEXT T1, T11): shown from the start screen on, so nobody speaks into a
// browser that can't hear them. Typing and buttons work everywhere, so it never blocks anything.

// "Brave can't…", but never "Chrome can't… open it in Chrome" (a Chrome with speech turned off by policy).
const called = (name) => (['Chrome', 'Edge', 'unknown'].includes(name) ? 'this browser' : name);
const capital = (text) => text[0].toUpperCase() + text.slice(1);

const MESSAGES = {
  insecure: ({ host }) => ({
    hi: 'यहाँ माइक नहीं चलेगा। यह पेज http://localhost:8080 पर खोलिए।',
    en: `The browser blocks the microphone on ${host || 'this address'}: it only works on localhost or HTTPS. Open http://localhost:8080 instead.`,
  }),
  'no-recognition': ({ name }) => ({
    hi: 'इस ब्राउज़र में आवाज़ पहचानने की सुविधा नहीं है। कृपया Google Chrome या Microsoft Edge में खोलिए।',
    en: `${capital(called(name))} can't recognise speech. Please open this page in Google Chrome or Microsoft Edge. You can still type or tap every answer.`,
  }),
  unsupported: ({ name }) => ({
    hi: 'आवाज़ पहचानना सिर्फ़ Google Chrome या Microsoft Edge में ठीक से चलता है।',
    en: `Speech recognition only works reliably in Google Chrome or Microsoft Edge; in ${called(name)} it usually fails. You can still type or tap every answer.`,
  }),
};

/** The check, done once per page load. */
export function useBrowserCheck() {
  const [check] = useState(() => {
    const facts = browserFacts();
    return { ...checkBrowser(facts), host: facts.host };
  });
  return check;
}

export function BrowserBanner({ check }) {
  if (check.ok) return null;
  const text = MESSAGES[check.problem](check);
  return (
    <div className="top-banner" role="alert">
      <span className="top-banner__icon" aria-hidden="true">
        🌐
      </span>
      <div>
        <p lang="hi" className="top-banner__main">
          {text.hi}
        </p>
        <p lang="en" className="top-banner__how">
          {text.en}
        </p>
      </div>
    </div>
  );
}
