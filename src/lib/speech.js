// The only module that touches the Web Speech API. Everything else (flow engine, UI) talks to the object
// returned by createSpeech(), so a different speech service could replace this file without engine changes.
//
// Browser objects are passed in (createSpeech(env)), which keeps this testable with fakes. In the app,
// use createSpeech(browserSpeechEnv()).
//
// Rules from PROJECT_CONTEXT §4 and CLAUDE.md:
//   T3  `confidence` is never read; callers get the alternatives in Chrome's order and validate them
//   T4  interimResults = true, maxAlternatives = 3, one listen per question. Owner decision 29 Nov (quiet speakers
//       were missed): continuous = true on desktop with our own end 1.8 s after the last words, false on mobile
//       (where continuous is unstable); interim text counts if Chrome ends without a final; a silent session is
//       restarted without a word until a 12 s window is over. Nothing is dropped for being short or quiet.
//   T5  strict half-duplex: speaking closes the mic; listening waits for speech to end plus GAP_MS
//   T6  one short sentence per utterance, with a length-based watchdog (max ~12 s) that calls cancel();
//       punctuation is never sent to the voice (cleanForSpeech)
//   T7  voices load asynchronously: wait for 'voiceschanged', but never forever
//
// Voices (bug found in the first real Chrome test on a Mac): Hindi prompts were read as "comma, question mark".
// An English voice skips Devanagari and reads only the symbols (Rishi gets through a Hindi sentence in 0.4 s;
// Lekha takes 2.7 s). The old code could hand Hindi text to an English voice: it kept the first voice list it
// saw (Chrome can list voices in more than one batch, with its Google voices last), and it fell back to en-IN
// when that list had no Hindi voice. So:
//   - the voice list is read again for every utterance, never kept;
//   - each sentence gets its lang from its own text ('hi-IN' if it has any Devanagari, else 'en-IN');
//   - Devanagari is only ever spoken by a Hindi voice. With no Hindi voice it isn't spoken at all (the text
//     stays on screen, and the app shows how to install one).

export const VOICE_WAIT_MS = 2000;
export const MAX_UTTERANCE_MS = 12000;
export const DEFAULT_RATE = 0.9;
export const LISTEN_MS = 12000; // the whole listening window, silent restarts included
export const END_SILENCE_MS = 1800;
// listen() waiting on an older speak() that is still running: poll this often (a real macrotask), and after
// LISTEN_WAIT_CAP_MS cancel that speech and listen anyway.
export const STALE_POLL_MS = 50;
export const LISTEN_WAIT_CAP_MS = 3000; // continuous mode: the answer is over this long after the last words
export const STOP_GRACE_MS = 1500; // after stop(), how long Chrome gets to end the session before abort()
// T5: quiet gap between the end of speech and opening the mic. Branch exp/mic-timing: 0 (was 300 ms), to measure
// how long Chrome itself takes; env.gapMs overrides it.
export const GAP_MS = 0;

// Silent voices (second real Chrome test on a Mac: with Lekha first, nothing was heard and nothing failed).
// A voice can be listed and still not play: speak() then never starts, or "ends" at once. Each utterance is
// checked; a voice that fails is dropped for the rest of the page session and the same sentence is retried with
// the next voice (Lekha -> Google हिन्दी -> any hi-*).
export const START_TIMEOUT_MS = 1500; // no onstart by now, and the engine is idle: the voice is broken
export const STUCK_MS = 3000; // the engine says speaking/pending but nothing has started by now: stuck
export const MIN_SPEECH_MS = 300; // an utterance can't really be spoken faster than this…
export const MIN_MS_PER_CHAR = 35; // …or than this per letter (Lekha takes ~120 ms; a skipping voice ~20 ms)

// Recognition error codes -> what the flow should do and say (PROJECT_CONTEXT §6 "When things go wrong").
const RECOGNITION_ERRORS = {
  'no-speech': {
    kind: 'no-speech', retry: true, typed: false,
    hi: 'आवाज़ नहीं आई, कृपया बोलिए।', en: "I didn't hear anything, please speak.",
  },
  'audio-capture': {
    kind: 'mic', retry: false, typed: true,
    hi: 'माइक नहीं मिला, कोई बात नहीं।', en: "No microphone was found, that's all right.",
    fix_hi: 'माइक या हेडसेट ठीक से लगाइए, फिर 🎤 बटन दबाइए।',
    fix_en: 'Plug in or switch on a microphone or headset, then press the 🎤 button. On a Mac, also allow Chrome in System Settings → Privacy & Security → Microphone.',
  },
  'not-allowed': {
    kind: 'permission', retry: false, typed: true,
    hi: 'माइक की अनुमति नहीं मिली, कोई बात नहीं।',
    en: "The microphone isn't allowed, that's all right.",
    fix_hi: 'पता-बार में बाईं ओर के निशान पर दबाइए, फिर माइक्रोफ़ोन → Allow चुनिए। फिर 🎤 बटन दबाइए।',
    fix_en: 'Click the icon at the left of the address bar → Microphone → Allow. Then press the 🎤 button (reload the page if it still does not listen).',
  },
  network: {
    kind: 'browser', retry: false, typed: true,
    hi: 'अभी आवाज़ नहीं पहचानी जा रही, कोई बात नहीं।',
    en: "Speech can't be recognised right now, that's all right.",
    fix_hi: 'इंटरनेट जाँचिए। Brave या Opera में आवाज़ नहीं पहचानी जाती, Google Chrome या Microsoft Edge में खोलिए। फिर 🎤 बटन दबाइए।',
    fix_en: "Chrome sends speech to Google's service, so check the internet connection. Brave, Opera and Vivaldi are refused by it: use Google Chrome or Microsoft Edge. Then press the 🎤 button.",
  },
  'language-not-supported': {
    kind: 'browser', retry: false, typed: true,
    hi: 'यह ब्राउज़र यह भाषा नहीं पहचानता, कृपया लिखकर जवाब दीजिए।',
    en: "This browser can't recognise this language, please type your answer.",
    fix_hi: 'Google Chrome या Microsoft Edge में खोलिए।',
    fix_en: 'This browser has no Hindi or Indian English recognition. Use Google Chrome or Microsoft Edge.',
  },
  unsupported: {
    kind: 'browser', retry: false, typed: true,
    hi: 'यह ब्राउज़र आवाज़ नहीं पहचानता, Chrome या Edge इस्तेमाल करें।',
    en: "This browser can't listen, please use Chrome or Edge.",
    fix_hi: 'Google Chrome या Microsoft Edge में खोलिए।',
    fix_en: 'Open this page in Google Chrome or Microsoft Edge.',
  },
  unknown: {
    kind: 'unknown', retry: true, typed: true,
    hi: 'कुछ गड़बड़ हुई, कृपया दोबारा बोलिए।', en: 'Something went wrong, please say it again.',
  },
};
// Brave, Opera and Vivaldi expose the API but the service refuses them (PROJECT_CONTEXT T1).
RECOGNITION_ERRORS['service-not-allowed'] = RECOGNITION_ERRORS.network;

/**
 * { code, kind, retry, typedFallback, message: { hi, en }, fix: { hi, en } | null } for a SpeechRecognition error
 * code. `message` is spoken (one short sentence); `fix` is the steps to solve it, shown on screen.
 */
export function mapRecognitionError(code) {
  const e = RECOGNITION_ERRORS[code] || RECOGNITION_ERRORS.unknown;
  const fix = e.fix_hi ? { hi: e.fix_hi, en: e.fix_en } : null;
  return { code, kind: e.kind, retry: e.retry, typedFallback: e.typed, message: { hi: e.hi, en: e.en }, fix };
}

/** The real browser objects, or nulls where the browser lacks them. */
export function browserSpeechEnv(win = globalThis) {
  return {
    SpeechRecognition: win.SpeechRecognition || win.webkitSpeechRecognition || null,
    speechSynthesis: win.speechSynthesis || null,
    SpeechSynthesisUtterance: win.SpeechSynthesisUtterance || null,
    setTimeout: (fn, ms) => win.setTimeout(fn, ms),
    clearTimeout: (id) => win.clearTimeout(id),
    now: () => (win.performance?.now ? win.performance.now() : Date.now()),
    // continuous = true is unstable on mobile (T4); on desktop it lets quiet, slow speakers pause mid-answer.
    continuous: !/Android|iPhone|iPad|iPod|Mobile/i.test(win.navigator?.userAgent || ''),
    debug: /[?&]debug=1\b/.test(win.location?.search || ''),
  };
}

const DEVANAGARI = /[\u0900-\u097F]/;
const HINDI_VOICE = /^hi(?:[-_]|$)/i;
const INDIAN_ENGLISH_VOICE = /^en[-_]IN$/i;
const ENGLISH_VOICE = /^en(?:[-_]|$)/i;

/** The language to speak a piece of text in: 'hi-IN' if it has any Devanagari, otherwise 'en-IN'. */
export function textLang(text) {
  return DEVANAGARI.test(String(text ?? '')) ? 'hi-IN' : 'en-IN';
}

/**
 * A Hindi voice, or null if there is none. Installed (local) voices first: they start at once, work offline and
 * don't hit Chrome's cut-off on long network utterances. Lekha (macOS) first among them, then any other local one
 * (e.g. Microsoft Kalpana or Hemant on Windows). Then Chrome's network "Google हिन्दी", then any hi-* voice.
 */
export function pickHindiVoice(voices) {
  const hindi = (voices || []).filter((v) => HINDI_VOICE.test(v.lang || ''));
  const local = hindi.filter((v) => v.localService === true);
  return (
    local.find((v) => /lekha/i.test(v.name)) ||
    local[0] ||
    hindi.find((v) => /google/i.test(v.name)) ||
    hindi[0] ||
    null
  );
}

/** A voice for English text: en-IN, then the Hindi voice (Indian accent, reads English well), then any en-*. */
export function pickEnglishVoice(voices) {
  const list = voices || [];
  return (
    list.find((v) => INDIAN_ENGLISH_VOICE.test(v.lang || '')) ||
    pickHindiVoice(list) ||
    list.find((v) => ENGLISH_VOICE.test(v.lang || '')) ||
    null
  );
}

/**
 * The voice for one sentence in `lang` ('hi-IN' or 'en-IN', see textLang). Hindi text only ever gets a Hindi
 * voice: null means "don't speak it". For English text, null means "let the browser choose".
 */
export function pickVoice(voices, lang) {
  return /^hi/i.test(lang) ? pickHindiVoice(voices) : pickEnglishVoice(voices);
}

const voiceInfo = (voice) => (voice ? { name: voice.name, lang: voice.lang, local: voice.localService === true } : null);
const voiceKey = (voice) => voice.voiceURI || `${voice.name}|${voice.lang}`;

/** The shortest time a sentence can really take to say; ending sooner means the voice skipped it. */
export function minSpeechMs(text) {
  return Math.max(MIN_SPEECH_MS, String(text ?? '').replace(/\s/g, '').length * MIN_MS_PER_CHAR);
}
const sameVoice = (a, b) => a?.name === b?.name && a?.lang === b?.lang && a?.local === b?.local;

/** Watchdog budget for one utterance: generous for its length, never more than MAX_UTTERANCE_MS (T6). */
export function estimateSpeechMs(text, rate = DEFAULT_RATE) {
  return Math.round(Math.min(MAX_UTTERANCE_MS, Math.max(2500, 1500 + (String(text).length * 110) / rate)));
}

/**
 * Make one sentence safe to speak: no symbol may reach the voice, because a voice that can't read the words
 * reads the symbols instead ("comma, question mark"). Commas, colons, quotes, brackets, slashes, dashes and
 * the like become spaces. Kept: letters, digits, "1,50,000" as 150000, a decimal point (1.5) and the
 * apostrophe inside an English word (didn't), which no voice reads aloud.
 */
export function cleanForSpeech(sentence) {
  const rupees = textLang(sentence) === 'hi-IN' ? 'रुपये' : 'rupees';
  return String(sentence ?? '')
    .normalize('NFC')
    .replace(/[‌‍]/g, '') // zero-width (non-)joiners are part of a Devanagari word, not a gap
    .replace(/(\d),(?=\d)/g, '$1') // 1,50,000 -> 150000
    .replace(/₹\s*([\d.]+)/g, `$1 ${rupees}`)
    .replace(/([A-Za-z])['’](?=[A-Za-z])/g, '$1\u0001') // keep didn't, it's
    .replace(/(\d)\.(?=\d)/g, '$1\u0002') // keep 1.5
    .replace(/[^\p{L}\p{M}\p{N}\s\u0001\u0002]/gu, ' ')
    .replace(/\u0001/g, "'")
    .replace(/\u0002/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * One sentence per utterance (T6), cleaned for speaking: split at । ॥ ? ! and at a full stop that isn't a
 * decimal point; those marks are dropped, and so is everything cleanForSpeech removes.
 */
export function splitSentences(text) {
  return String(text ?? '')
    .split(/[।॥?!]+|(?<!\d)\.|\.(?!\d)/)
    .map(cleanForSpeech)
    .filter(Boolean);
}

export function createSpeech(env) {
  const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = env;
  const wait = (ms) => new Promise((resolve) => env.setTimeout(resolve, ms));
  const now = env.now || (() => Date.now());

  let voicesPromise = null;
  let generation = 0; // bumped by cancelSpeech(), so a multi-sentence speak() stops between sentences
  let finishCurrent = null; // resolves the utterance in flight
  const alive = new Set(); // Chrome can garbage-collect an utterance mid-speech and never fire onend; keep refs
  const bad = new Map(); // voiceKey -> reason: voices that didn't play, skipped for the rest of the session

  // What the app shows about voices: the Hindi-voice banner, and the ?debug=1 line.
  //   ready        the first wait for voices is over
  //   hindi        { name, lang, local } of the voice Hindi text gets, or null (Hindi text is then not spoken)
  //   hindiBroken  there are Hindi voices, but every one of them failed to play
  //   english      the voice English text gets, or null (browser default)
  //   failures     [{ voice, reason }] voices dropped this session ('no-start', 'too-short', 'stuck', 'error …')
  //   last         the last sentence: { text, lang, voice: name | null, local, spoken: false when skipped }
  let report = { ready: false, hindi: null, hindiBroken: false, english: null, failures: [], last: null, timeline: [] };
  const watchers = new Set();
  const setReport = (patch) => {
    report = { ...report, ...patch };
    watchers.forEach((fn) => fn(report));
  };
  const currentVoices = () => (synth ? synth.getVoices() || [] : []);
  const usableVoices = () => currentVoices().filter((v) => !bad.has(voiceKey(v)));
  function refreshVoices() {
    const usable = usableVoices();
    const hindi = voiceInfo(pickHindiVoice(usable));
    const english = voiceInfo(pickEnglishVoice(usable));
    const hindiBroken = !hindi && Boolean(pickHindiVoice(currentVoices()));
    if (!sameVoice(hindi, report.hindi) || !sameVoice(english, report.english) || hindiBroken !== report.hindiBroken) {
      setReport({ hindi, english, hindiBroken });
    }
  }
  function markBad(voice, reason) {
    bad.set(voiceKey(voice), reason);
    setReport({ failures: [...report.failures, { voice: voice.name, reason }] });
    refreshVoices();
  }
  // Voices can arrive or change at any time (Chrome's Google voices load late; a newly installed voice).
  synth?.addEventListener?.('voiceschanged', refreshVoices);

  /** Wait (once) until a Hindi voice is listed, or VOICE_WAIT_MS at most. Resolves to the voice list. */
  function loadVoices(timeoutMs = VOICE_WAIT_MS) {
    if (!synth) {
      if (!report.ready) setReport({ ready: true });
      return Promise.resolve([]);
    }
    if (!voicesPromise) {
      voicesPromise = new Promise((resolve) => {
        let timer = null;
        const done = () => {
          env.clearTimeout(timer);
          synth.removeEventListener?.('voiceschanged', onChange);
          refreshVoices();
          setReport({ ready: true });
          resolve(currentVoices());
        };
        const onChange = () => pickHindiVoice(currentVoices()) && done();
        if (pickHindiVoice(currentVoices())) return done();
        timer = env.setTimeout(done, timeoutMs); // some Linux / headless builds never fire voiceschanged
        synth.addEventListener?.('voiceschanged', onChange);
      });
    }
    return voicesPromise;
  }

  /** A stuck Chrome synthesizer only recovers after cancel(); resume() undoes a pause Chrome sometimes leaves. */
  function resetEngine() {
    synth.cancel();
    synth.resume?.();
  }

  /**
   * Say one sentence with one voice. Resolves to { how, reason }:
   *   end        it was spoken
   *   broken     the voice didn't play: never started ('no-start'), ended too soon ('too-short'), or an error
   *   stuck      the engine stayed busy for STUCK_MS without starting it
   *   blocked    speech isn't allowed yet (no tap on the page): no voice is to blame
   *   watchdog   it started but hung (T6)
   *   cancelled  cancelSpeech()
   */
  async function speakOne(sentence, voice, lang, rate) {
    if (synth.speaking || synth.pending) {
      synth.cancel();
      await wait(80); // Chrome may drop an utterance queued in the same tick as cancel()
    }
    return new Promise((resolve) => {
      const utterance = new Utterance(sentence);
      utterance.lang = lang; // from the text itself, not the voice or the UI language
      if (voice) utterance.voice = voice;
      utterance.rate = rate;

      let settled = false;
      let startedAt = null;
      const timers = [];
      const cancelThis = (how) => finish(how); // what cancelSpeech() calls
      const finish = (how, reason = null) => {
        if (settled) return;
        settled = true;
        timers.forEach((id) => env.clearTimeout(id));
        alive.delete(utterance);
        if (finishCurrent === cancelThis) finishCurrent = null;
        resolve({ how, reason });
      };
      // Settle first: cancel() makes Chrome fire onerror('interrupted'), which must not read as a user cancel.
      const giveUp = (how, reason) => {
        finish(how, reason);
        synth.cancel();
      };

      timers.push(
        env.setTimeout(() => {
          if (startedAt !== null) return;
          if (!synth.speaking && !synth.pending) return giveUp('broken', 'no-start'); // dropped: nothing queued
          // The engine says it is busy but nothing started: allow it until STUCK_MS.
          timers.push(env.setTimeout(() => startedAt === null && giveUp('stuck', 'stuck'), STUCK_MS - START_TIMEOUT_MS));
        }, START_TIMEOUT_MS),
      );
      utterance.onstart = () => {
        startedAt = now();
        timers.push(env.setTimeout(() => giveUp('watchdog'), estimateSpeechMs(sentence, rate))); // T6
      };
      utterance.onend = () => {
        if (startedAt === null) return finish('broken', 'no-start');
        if (now() - startedAt < minSpeechMs(sentence)) return finish('broken', 'too-short');
        finish('end');
      };
      utterance.onerror = (e) => {
        const code = e?.error;
        if (code === 'interrupted' || code === 'canceled') return finish('cancelled');
        if (code === 'not-allowed') return finish('blocked', code);
        finish('broken', `error ${code || 'unknown'}`);
      };
      alive.add(utterance);
      finishCurrent = cancelThis;
      synth.speak(utterance);
    });
  }

  /**
   * Speak text, one sentence per utterance, each with the voice for its own language. Never rejects.
   * A voice that doesn't play is dropped and the sentence is said again with the next one. Resolves to:
   *   'end'       every sentence finished
   *   'no-voice'  some Hindi text was not spoken: no Hindi voice, or none that plays (it stays on screen)
   *   'broken'    English text didn't play with any voice
   *   'blocked'   speech isn't allowed before a tap on the page
   *   'watchdog'  a sentence hung and was cancelled (the flow carries on; the text is on screen)
   *   'cancelled' cancelSpeech() was called
   *   'silent'    no synthesizer or no voices: nothing was spoken (headless, some Linux builds)
   * The language comes from the text (textLang), so the UI language option is not needed.
   */
  async function speakSentences(text, { rate = DEFAULT_RATE, onLastSentence } = {}) {
    const sentences = splitSentences(text);
    if (!synth || !Utterance || !sentences.length) return 'silent';
    const myGeneration = generation;
    await loadVoices();
    if (myGeneration !== generation) return 'cancelled';
    if (!currentVoices().length) return 'silent';
    refreshVoices();

    let outcome = 'end';
    let lastCalled = false;
    for (const [index, sentence] of sentences.entries()) {
      const lang = textLang(sentence);
      let retriedStuck = false;
      for (;;) {
        // Read the list now, not when loading: Chrome adds its Google voices late.
        const voice = pickVoice(usableVoices(), lang);
        if (!voice && lang === 'hi-IN') {
          // Never hand Devanagari to an English voice: it would skip the words and read the punctuation.
          setReport({ last: { text: sentence, lang, voice: null, local: false, spoken: false } });
          outcome = 'no-voice';
          break;
        }
        setReport({ last: { text: sentence, lang, voice: voice?.name ?? null, local: voice?.localService === true, spoken: true } });
        // ?earlymic (experiment): the mic may start while the last sentence (the question) is being said.
        if (index === sentences.length - 1 && !lastCalled) {
          lastCalled = true;
          onLastSentence?.();
        }
        const { how, reason } = await speakOne(sentence, voice, lang, rate);
        if (myGeneration !== generation || how === 'cancelled') return 'cancelled';
        if (how === 'blocked') return 'blocked';
        if (how === 'stuck' && !retriedStuck) {
          retriedStuck = true; // a stuck engine gets one more go with the same voice
          resetEngine();
          await wait(80);
          continue;
        }
        if (how === 'stuck' || how === 'broken') {
          if (!voice) {
            outcome = 'broken'; // the browser's own default voice failed: nothing left to try
            break;
          }
          markBad(voice, reason);
          continue; // the same sentence, with the next voice
        }
        if (how !== 'end') outcome = how;
        break;
      }
    }
    return outcome;
  }

  /** Before a session's first utterance: clear anything stuck from before (cancel) and un-pause (resume). */
  function prime() {
    cancelSpeech();
    synth?.resume?.();
  }

  function cancelSpeech() {
    generation += 1;
    if (synth) synth.cancel();
    if (finishCurrent) finishCurrent('cancelled');
  }

  // -------------------------------------------------------------------------------------------- listening

  const Recognition = env.SpeechRecognition;
  let activeRecognition = null; // { rec, cancel }

  // The timeline of the last listen, for ?debug=1 and the console: { ms, type, detail }.
  let timeline = [];
  const record = (t0, type, detail = '') => {
    const ms = Math.round(now() - t0);
    timeline = [...timeline, { ms, type, detail }];
    setReport({ timeline });
    if (env.debug) console.log(`[listen +${ms} ms] ${type}${detail ? ` ${detail}` : ''}`); // eslint-disable-line no-console
  };

  /**
   * Listen for one answer (T4). Never rejects. Resolves to:
   *   { type: 'result', alternatives: string[] }   in Chrome's order; validate them, don't trust them
   *   { type: 'error', error }                      see mapRecognitionError(); silence is 'no-speech'
   *   { type: 'cancelled' }                         cancelListening() or a newer listen() was called
   * Nothing is dropped for being quiet or short; only validators and the read-back decide:
   *   - interim text counts as the answer when Chrome ends without a final result;
   *   - a session that ends in silence is restarted without a word until `maxMs` is over;
   *   - continuous (desktop): the answer ends END_SILENCE_MS after the last words, so a pause doesn't cut it.
   * onInterim(text, isFinal) feeds the live transcript; onAudioStart() fires once the mic really captures (the
   * "अब बोलिए" cue).
   */
  function startSession({ lang = 'hi-IN', maxMs = LISTEN_MS, onInterim, onAudioStart, continuous = env.continuous === true, questionDone = null } = {}) {
    if (!Recognition) return Promise.resolve({ type: 'error', error: mapRecognitionError('unsupported') });
    if (activeRecognition) activeRecognition.cancel(); // never two sessions at once
    const t0 = now();
    timeline = [];
    setReport({ listenStartedAt: t0 }); // research sessions measure delays from the end of the question
    const log = (type, detail) => record(t0, type, detail);

    return new Promise((resolve) => {
      let rec = null;
      let settled = false;
      let cancelled = false;
      let windowOver = false;
      let audioStarted = false;
      // ?earlymic: closed until the question has been said; results before then are the app's own voice.
      let open = !questionDone;
      let cutoff = 0; // results below this index were finished before the question ended: dropped
      let windowStart = now();
      let finals = []; // per result index: alternatives
      let interim = null; // the newest result that isn't final yet: alternatives
      let endTimer = null;
      const timers = [];
      const session = {};

      const done = (outcome) => {
        if (settled) return;
        settled = true;
        timers.forEach((id) => env.clearTimeout(id));
        env.clearTimeout(endTimer);
        if (activeRecognition === session) activeRecognition = null;
        resolve(cancelled ? { type: 'cancelled' } : outcome);
      };
      const alternatives = (r) => [...new Set(Array.from(r, (alt) => String(alt.transcript ?? '').trim()).filter(Boolean))];
      /** What was said so far: the finals, plus words not yet final (interim-as-final). null if nothing. */
      const heard = () => {
        const parts = finals.filter(Boolean);
        if (interim?.length) parts.push(interim);
        if (!parts.length) return null;
        return parts.length === 1 ? parts[0] : [parts.map((alts) => alts[0]).join(' ')];
      };
      const stopNow = (why) => {
        log('stop', why);
        try {
          rec?.stop();
        } catch {
          /* already ended */
        }
      };

      const attempt = () => {
        const r = new Recognition();
        rec = r;
        r.lang = lang;
        r.continuous = continuous;
        r.interimResults = true;
        r.maxAlternatives = 3;
        let errorCode = null;

        r.onstart = () => log('start');
        // The cue: audiostart, or failing that the first sign of sound, speech or words.
        const audioIsOn = () => {
          if (audioStarted) return;
          audioStarted = true;
          if (open) onAudioStart?.(); // with ?earlymic, the cue waits for the end of the question
        };
        r.onaudiostart = () => {
          log('audiostart');
          audioIsOn();
        };
        r.onsoundstart = () => {
          log('soundstart');
          audioIsOn();
        };
        r.onspeechstart = () => {
          log('speechstart');
          audioIsOn();
        };
        r.onspeechend = () => log('speechend');
        r.onsoundend = () => log('soundend');
        r.onaudioend = () => log('audioend');
        r.onresult = (event) => {
          audioIsOn();
          if (!open) {
            // The question itself (or nothing): drop it, and every result already finished
            let finished = 0;
            while (finished < event.results.length && event.results[finished]?.isFinal) finished++;
            cutoff = finished;
            log('ignored', `"${event.results[event.results.length - 1]?.[0]?.transcript ?? ''}" (before the question ended)`);
            return;
          }
          interim = null;
          for (let i = Math.max(event.resultIndex, cutoff); i < event.results.length; i++) {
            const result = event.results[i];
            if (result.isFinal) finals[i] = alternatives(result);
            else interim = alternatives(result);
            log('result', `${result.isFinal ? 'final' : 'interim'} "${result[0]?.transcript ?? ''}"`);
          }
          const text = heard()?.[0] ?? '';
          onInterim?.(text, !interim);
          if (continuous) {
            env.clearTimeout(endTimer);
            endTimer = env.setTimeout(() => stopNow(`${END_SILENCE_MS} ms after the last words`), END_SILENCE_MS);
          }
        };
        r.onerror = (event) => {
          errorCode = event?.error || 'unknown';
          log('error', errorCode);
        };
        r.onend = () => {
          log('end');
          if (rec !== r || settled) return;
          const said = heard();
          if (said) return done({ type: 'result', alternatives: said });
          const code = errorCode && errorCode !== 'aborted' ? errorCode : 'no-speech';
          // Silence: listen again without a word, as long as the window lasts. Real errors end it at once.
          if (code === 'no-speech' && !windowOver && (!open || now() - windowStart < maxMs - 500)) {
            log('restart', 'silent');
            finals = [];
            interim = null;
            cutoff = 0;
            return attempt();
          }
          done({ type: 'error', error: mapRecognitionError(code) });
        };
        try {
          r.start();
        } catch {
          log('error', 'start() failed');
          done({ type: 'error', error: mapRecognitionError('unknown') }); // e.g. InvalidStateError
        }
      };

      // The window: stop() first, so whatever was said still comes back; abort() if Chrome doesn't end.
      // With ?earlymic it starts once the question has been said.
      const startWindow = () => {
        windowStart = now();
        timers.push(
          env.setTimeout(() => {
            windowOver = true;
            stopNow('listening window over');
          }, maxMs),
        );
        timers.push(
          env.setTimeout(() => {
            try {
              rec?.abort();
            } catch {
              /* already ended */
            }
            const said = heard();
            done(said ? { type: 'result', alternatives: said } : { type: 'error', error: mapRecognitionError('no-speech') });
          }, maxMs + STOP_GRACE_MS),
        );
      };
      if (questionDone) {
        questionDone.then(() => {
          if (settled) return;
          open = true;
          log('questionend', `mic started ${Math.round(now() - t0)} ms before`);
          if (audioStarted) onAudioStart?.();
          startWindow();
        });
      } else startWindow();

      // Push-to-talk released: end the answer now, keeping whatever was said (stop(), not abort()).
      session.finish = () => {
        windowOver = true;
        if (!settled) stopNow('push-to-talk released');
      };
      session.cancel = () => {
        cancelled = true;
        done({ type: 'cancelled' }); // settle first: abort() fires onend, which must not start a silent restart
        try {
          rec?.abort();
        } catch {
          /* already ended */
        }
      };
      activeRecognition = session;
      log('listen', `${lang}, continuous=${continuous}`);
      attempt();
    });
  }

  // ------------------------------------------------------------------------------------- half-duplex (T5)
  // The app must never hear itself. These are the only public speak/listen entry points.

  let speaking = 0; // speak() calls in progress (covers the voice wait and the gaps between sentences)
  let speechTail = Promise.resolve(); // settles GAP_MS after the latest speech ends
  let pendingListen = null; // a listen() waiting for speech to finish

  /** Speak (see speakSentences for outcomes). Closes the mic first: never talk into an open mic. */
  function speak(text, options) {
    cancelListening();
    speaking += 1;
    const run = speakSentences(text, options).finally(() => {
      speaking -= 1;
    });
    const gap = env.gapMs ?? GAP_MS;
    speechTail = gap > 0 ? run.then(() => wait(gap)) : run.then(() => {}); // no gap: no timer either
    return run;
  }

  /**
   * Listen once (see startSession for outcomes). Waits until all speech has ended plus GAP_MS, and keeps
   * waiting if new speech starts during the gap. Calling speak() or cancelListening() meanwhile cancels it.
   */
  async function listen(options = {}) {
    cancelListening();
    // ?earlymic (experiment, against T5): start the mic now; what it hears before the speech ends is dropped.
    if (options.early) return startSession({ ...options, questionDone: speechTail });
    const ticket = { cancelled: false };
    pendingListen = ticket;
    let staleSince = null; // when we started waiting on an older speak() whose tail had already settled
    for (let tail = speechTail; ; tail = speechTail) {
      await tail;
      if (ticket.cancelled) return { type: 'cancelled' };
      if (tail !== speechTail) {
        staleSince = null; // new speech started: wait for its tail
        continue;
      }
      if (speaking === 0) break;
      // The latest tail has settled but an older speak() is still running. Re-awaiting a settled promise only
      // queues microtasks, so the old speech's timers (its end, its watchdog) could never fire and the tab froze.
      // Yield a real macrotask instead, and give up on the old speech after LISTEN_WAIT_CAP_MS.
      staleSince ??= now();
      if (now() - staleSince >= (env.listenWaitCapMs ?? LISTEN_WAIT_CAP_MS)) break;
      await wait(STALE_POLL_MS);
      if (ticket.cancelled) return { type: 'cancelled' };
    }
    // Never listen over old speech (T5): anything still speaking now is stale. Cancel it, clearing its watchdog.
    if (speaking > 0 || synth?.speaking || synth?.pending) cancelSpeech();
    pendingListen = null;
    const session = startSession(options);
    if (ticket.finish) activeRecognition?.finish?.(); // released before the mic even opened
    return session;
  }

  /** Speak a prompt, then listen for the answer. Resolves to the listen outcome plus { spoken }. */
  async function ask(prompt, { rate, ...listenOptions } = {}) {
    const spoken = speak(prompt, { rate });
    const heard = await listen(listenOptions);
    return { ...heard, spoken: await spoken };
  }

  function cancelListening() {
    if (pendingListen) {
      pendingListen.cancelled = true;
      pendingListen = null;
    }
    activeRecognition?.cancel();
  }

  /** End the open listen now and keep what was said (push-to-talk released). */
  function finishListening() {
    if (activeRecognition) activeRecognition.finish?.();
    else if (pendingListen) pendingListen.finish = true;
  }

  function cancelAll() {
    cancelSpeech();
    cancelListening();
  }

  return {
    loadVoices,
    /** The current voice report (see setReport above). Same object until something changes. */
    voiceReport: () => report,
    prime,
    /** Call fn(report) whenever the voice report changes. Returns an unsubscribe function. */
    subscribeVoices: (fn) => {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    speak,
    cancelSpeech,
    isSpeaking: () => speaking > 0 || Boolean(finishCurrent),
    canSpeak: () => Boolean(synth && Utterance),
    listen,
    ask,
    cancelListening,
    finishListening,
    cancelAll,
    isListening: () => Boolean(activeRecognition),
    canListen: () => Boolean(Recognition),
    /** The clock the timeline and listenStartedAt use (performance.now in the browser). */
    now,
  };
}
