// Can this browser do voice input here? (PROJECT_CONTEXT T1, T11). Pure: the caller passes in what the browser
// reports, so it is unit-tested without a browser. In the app, use checkBrowser(browserFacts()).
//
// Speech recognition only works in Google Chrome and Microsoft Edge. Brave, Opera, Vivaldi and plain Chromium
// have the API, but the speech service refuses them (a 'network' error). Safari's is unreliable, and Firefox
// has none for Hindi. The microphone also needs a secure page: localhost or HTTPS, not http://192.168.x.x.

/** What the browser reports about itself. */
export function browserFacts(win = globalThis) {
  const nav = win.navigator || {};
  return {
    hasRecognition: Boolean(win.SpeechRecognition || win.webkitSpeechRecognition),
    brands: nav.userAgentData?.brands?.map((b) => b.brand) ?? null,
    userAgent: nav.userAgent || '',
    isBrave: Boolean(nav.brave),
    secure: win.isSecureContext !== false,
    host: win.location?.host || '',
  };
}

/** A short browser name, from the client-hint brands when there are any, otherwise from the user agent. */
export function browserName({ brands = null, userAgent = '', isBrave = false } = {}) {
  const has = (brand) => Boolean(brands?.includes(brand));
  if (isBrave || has('Brave')) return 'Brave';
  if (/CriOS|EdgiOS|FxiOS/.test(userAgent)) return 'iOS browser'; // all of them are Safari underneath
  if (has('Microsoft Edge') || /Edg\//.test(userAgent)) return 'Edge';
  if (has('Opera') || /OPR\//.test(userAgent)) return 'Opera';
  if (has('Vivaldi') || /Vivaldi/.test(userAgent)) return 'Vivaldi';
  if (/SamsungBrowser/.test(userAgent)) return 'Samsung Internet';
  if (/Firefox\//.test(userAgent)) return 'Firefox';
  if (has('Google Chrome')) return 'Chrome';
  if (brands) return has('Chromium') ? 'Chromium' : 'unknown'; // brands without Google Chrome: not Chrome
  if (/Chrome\//.test(userAgent)) return 'Chrome'; // an older Chrome without client hints
  if (/Safari\//.test(userAgent)) return 'Safari';
  return 'unknown';
}

/**
 * { ok, problem, name }. problem:
 *   null             Chrome or Edge on a secure page: voice should work
 *   'insecure'       not localhost or HTTPS: the browser blocks the microphone
 *   'no-recognition' the browser has no speech recognition at all (Firefox, old browsers)
 *   'unsupported'    it has the API, but it is known to fail or be unreliable (Brave, Opera, Safari…)
 * Typing and buttons work in every case.
 */
export function checkBrowser(facts) {
  const name = browserName(facts);
  if (!facts.secure) return { ok: false, problem: 'insecure', name };
  if (!facts.hasRecognition) return { ok: false, problem: 'no-recognition', name };
  if (name === 'Chrome' || name === 'Edge') return { ok: true, problem: null, name };
  return { ok: false, problem: 'unsupported', name };
}
