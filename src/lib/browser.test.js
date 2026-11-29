import { describe, it, expect } from 'vitest';
import { browserFacts, browserName, checkBrowser } from './browser.js';

const UA = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0',
  opera: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36 OPR/120.0.0.0',
  vivaldi: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36 Vivaldi/7.5',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15.0; rv:150.0) Gecko/20100101 Firefox/150.0',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0 Mobile/15E148 Safari/604.1',
  samsung: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36',
};
const facts = (over) => ({ hasRecognition: true, brands: null, userAgent: '', isBrave: false, secure: true, host: 'localhost:8080', ...over });

describe('browserName', () => {
  it.each([
    [{ brands: ['Chromium', 'Not.A/Brand', 'Google Chrome'], userAgent: UA.chromeMac }, 'Chrome'],
    [{ brands: ['Chromium', 'Not.A/Brand', 'Google Chrome'], userAgent: UA.chromeMac.replace('Chrome/', 'HeadlessChrome/') }, 'Chrome'],
    [{ brands: ['Microsoft Edge', 'Chromium', 'Not.A/Brand'], userAgent: UA.edge }, 'Edge'],
    [{ brands: ['Chromium', 'Not.A/Brand'], userAgent: UA.chromeMac, isBrave: true }, 'Brave'],
    [{ brands: ['Brave', 'Chromium', 'Not.A/Brand'], userAgent: UA.chromeMac }, 'Brave'],
    [{ brands: ['Opera', 'Chromium', 'Not.A/Brand'], userAgent: UA.opera }, 'Opera'],
    [{ brands: ['Chromium', 'Not.A/Brand'], userAgent: UA.vivaldi }, 'Vivaldi'],
    [{ brands: ['Chromium', 'Not.A/Brand'], userAgent: UA.chromeMac }, 'Chromium'],
    [{ userAgent: UA.safari }, 'Safari'],
    [{ userAgent: UA.firefox }, 'Firefox'],
    [{ userAgent: UA.chromeIos }, 'iOS browser'],
    [{ userAgent: UA.samsung }, 'Samsung Internet'],
    [{ userAgent: UA.chromeMac }, 'Chrome'], // no client hints
    [{}, 'unknown'],
  ])('%j -> %s', (input, name) => expect(browserName(input)).toBe(name));
});

describe('checkBrowser', () => {
  it('Chrome and Edge on localhost are fine', () => {
    expect(checkBrowser(facts({ brands: ['Google Chrome'] }))).toEqual({ ok: true, problem: null, name: 'Chrome' });
    expect(checkBrowser(facts({ brands: ['Microsoft Edge'] }))).toEqual({ ok: true, problem: null, name: 'Edge' });
  });

  it('a page that is not localhost or HTTPS blocks the mic, even in Chrome', () => {
    expect(checkBrowser(facts({ brands: ['Google Chrome'], secure: false, host: '192.168.1.5:8080' }))).toMatchObject({
      ok: false, problem: 'insecure',
    });
  });

  it('no recognition API at all', () => {
    expect(checkBrowser(facts({ userAgent: UA.firefox, hasRecognition: false }))).toEqual({
      ok: false, problem: 'no-recognition', name: 'Firefox',
    });
  });

  it('the API is there but the service refuses the browser, or it is unreliable', () => {
    for (const over of [{ isBrave: true }, { userAgent: UA.opera }, { userAgent: UA.safari }, { brands: ['Chromium'] }]) {
      expect(checkBrowser(facts(over)).problem, JSON.stringify(over)).toBe('unsupported');
    }
  });

  it('reads the facts from a window', () => {
    const win = {
      webkitSpeechRecognition: function Fake() {},
      navigator: { userAgent: UA.chromeMac, userAgentData: { brands: [{ brand: 'Google Chrome', version: '158' }] } },
      isSecureContext: true,
      location: { host: 'localhost:8080' },
    };
    expect(browserFacts(win)).toEqual({
      hasRecognition: true, brands: ['Google Chrome'], userAgent: UA.chromeMac, isBrave: false, secure: true, host: 'localhost:8080',
    });
    expect(browserFacts({})).toMatchObject({ hasRecognition: false, brands: null, secure: true });
  });
});
