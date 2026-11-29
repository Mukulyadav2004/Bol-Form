// The only module that touches the Web Speech API. Everything else (flow engine, UI) talks to the object
// returned by createSpeech(), so a different speech service could replace this file without engine changes.
//
// Browser objects are passed in (createSpeech(env)), which keeps this testable with fakes. In the app,
// use createSpeech(browserSpeechEnv()).
//
// Rules from PROJECT_CONTEXT §4 and CLAUDE.md:
//   T3  `confidence` is never read; callers get the alternatives in Chrome's order and validate them
//   T4  continuous = false, interimResults = true (live transcript only), maxAlternatives = 3, one session per question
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
export const LISTEN_MS = 8000; // PROJECT_CONTEXT §6: listen for up to about 8 s
export const STOP_GRACE_MS = 1500; // after stop(), how long Chrome gets to end the session before abort()
export const GAP_MS = 300; // T5: quiet gap between the end of speech and opening the mic

// Recognition error codes -> what the flow should do and say (PROJECT_CONTEXT §6 "When things go wrong").
const RECOGNITION_ERRORS = {
  'no-speech': {
    kind: 'no-speech', retry: true, typed: false,
    hi: 'आवाज़ नहीं आई, कृपया बोलिए।', en: "I didn't hear anything, please speak.",
  },
  'audio-capture': {
    kind: 'mic', retry: false, typed: true,
    hi: 'माइक नहीं मिला, कृपया लिखकर जवाब दीजिए।', en: 'No microphone was found, please type your answer.',
    fix_hi: 'माइक या हेडसेट ठीक से लगाइए, फिर 🎤 बटन दबाइए।',
    fix_en: 'Plug in or switch on a microphone or headset, then press the 🎤 button. On a Mac, also allow Chrome in System Settings → Privacy & Security → Microphone.',
  },
  'not-allowed': {
    kind: 'permission', retry: false, typed: true,
    hi: 'माइक की अनुमति नहीं है, ऊपर ताले के निशान से अनुमति दीजिए।',
    en: 'The microphone is blocked, allow it from the lock icon in the address bar.',
    fix_hi: 'पता-बार में बाईं ओर के निशान पर दबाइए, फिर माइक्रोफ़ोन → Allow चुनिए। फिर 🎤 बटन दबाइए।',
    fix_en: 'Click the icon at the left of the address bar → Microphone → Allow. Then press the 🎤 button (reload the page if it still does not listen).',
  },
  network: {
    kind: 'browser', retry: false, typed: true,
    hi: 'इंटरनेट या ब्राउज़र की समस्या है, Chrome या Edge इस्तेमाल करें।',
    en: 'Internet or browser problem, please use Chrome or Edge.',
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

  let voicesPromise = null;
  let generation = 0; // bumped by cancelSpeech(), so a multi-sentence speak() stops between sentences
  let finishCurrent = null; // resolves the utterance in flight
  const alive = new Set(); // Chrome can garbage-collect an utterance mid-speech and never fire onend; keep refs

  // What the app shows about voices: the Hindi-voice banner, and the ?debug=1 line.
  //   ready    the first wait for voices is over
  //   hindi    { name, lang } of the voice Hindi text gets, or null (Hindi text is then not spoken)
  //   english  the voice English text gets, or null (browser default)
  //   last     the last sentence: { text, lang, voice: name | null, spoken: false when skipped }
  let report = { ready: false, hindi: null, english: null, last: null };
  const watchers = new Set();
  const setReport = (patch) => {
    report = { ...report, ...patch };
    watchers.forEach((fn) => fn(report));
  };
  const currentVoices = () => (synth ? synth.getVoices() || [] : []);
  function refreshVoices() {
    const voices = currentVoices();
    const hindi = voiceInfo(pickHindiVoice(voices));
    const english = voiceInfo(pickEnglishVoice(voices));
    if (!sameVoice(hindi, report.hindi) || !sameVoice(english, report.english)) setReport({ hindi, english });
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
      const finish = (how) => {
        if (settled) return;
        settled = true;
        env.clearTimeout(watchdog);
        alive.delete(utterance);
        if (finishCurrent === finish) finishCurrent = null;
        resolve(how);
      };
      const watchdog = env.setTimeout(() => {
        // Settle first: cancel() makes Chrome fire onerror('interrupted'), which must not read as a user cancel.
        finish('watchdog');
        synth.cancel(); // T6: a stuck synthesizer only recovers after cancel()
      }, estimateSpeechMs(sentence, rate));

      utterance.onend = () => finish('end');
      utterance.onerror = (e) => finish(e?.error === 'interrupted' || e?.error === 'canceled' ? 'cancelled' : 'error');
      alive.add(utterance);
      finishCurrent = finish;
      synth.speak(utterance);
    });
  }

  /**
   * Speak text, one sentence per utterance, each with the voice for its own language. Never rejects.
   * Resolves to:
   *   'end'       every sentence finished
   *   'no-voice'  some Hindi text was not spoken because there is no Hindi voice (it stays on screen)
   *   'watchdog'  a sentence hung and was cancelled (the flow carries on; the text is on screen)
   *   'error'     the synthesizer reported an error
   *   'cancelled' cancelSpeech() was called
   *   'silent'    no synthesizer or no voices: nothing was spoken (headless, some Linux builds)
   * The language comes from the text (textLang), so the UI language option is not needed.
   */
  async function speakSentences(text, { rate = DEFAULT_RATE } = {}) {
    const sentences = splitSentences(text);
    if (!synth || !Utterance || !sentences.length) return 'silent';
    const myGeneration = generation;
    await loadVoices();
    if (myGeneration !== generation) return 'cancelled';
    const voices = currentVoices(); // read now, not when loading: Chrome adds its Google voices late
    if (!voices.length) return 'silent';
    refreshVoices();

    let outcome = 'end';
    for (const sentence of sentences) {
      const lang = textLang(sentence);
      const voice = pickVoice(voices, lang);
      if (!voice && lang === 'hi-IN') {
        // Never hand Devanagari to an English voice: it would skip the words and read the punctuation.
        setReport({ last: { text: sentence, lang, voice: null, spoken: false } });
        outcome = 'no-voice';
        continue;
      }
      setReport({ last: { text: sentence, lang, voice: voice?.name ?? null, spoken: true } });
      const how = await speakOne(sentence, voice, lang, rate);
      if (myGeneration !== generation || how === 'cancelled') return 'cancelled';
      if (how !== 'end') outcome = how;
    }
    return outcome;
  }

  function cancelSpeech() {
    generation += 1;
    if (synth) synth.cancel();
    if (finishCurrent) finishCurrent('cancelled');
  }

  // -------------------------------------------------------------------------------------------- listening

  const Recognition = env.SpeechRecognition;
  let activeRecognition = null; // { rec, cancel }

  /**
   * One recognition session (T4). Never rejects. Resolves to:
   *   { type: 'result', alternatives: string[] }   in Chrome's order; validate them, don't trust them
   *   { type: 'error', error }                      see mapRecognitionError(); silence is 'no-speech'
   *   { type: 'cancelled' }                         cancelListening() or a newer listen() was called
   * onInterim(text, isFinal) feeds the live transcript.
   */
  function startSession({ lang = 'hi-IN', maxMs = LISTEN_MS, onInterim } = {}) {
    if (!Recognition) return Promise.resolve({ type: 'error', error: mapRecognitionError('unsupported') });
    if (activeRecognition) activeRecognition.cancel(); // never two sessions at once

    return new Promise((resolve) => {
      const rec = new Recognition();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      const finals = [];
      const timers = [];
      let errorCode = null;
      let cancelled = false;
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        timers.forEach((id) => env.clearTimeout(id));
        if (activeRecognition?.rec === rec) activeRecognition = null;
        if (cancelled) return resolve({ type: 'cancelled' });
        const results = finals.filter(Boolean);
        if (results.length) {
          // continuous=false gives one final result; if Chrome ever splits it, join the top choices.
          const alternatives = results.length === 1 ? results[0] : [results.map((alts) => alts[0]).join(' ')];
          return resolve({ type: 'result', alternatives });
        }
        const code = errorCode && errorCode !== 'aborted' ? errorCode : 'no-speech';
        resolve({ type: 'error', error: mapRecognitionError(code) });
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            const texts = Array.from(result, (alt) => String(alt.transcript ?? '').trim()).filter(Boolean);
            finals[i] = [...new Set(texts)];
          } else {
            interim += result[0]?.transcript ?? '';
          }
        }
        const finalText = finals.filter(Boolean).map((alts) => alts[0]).join(' ');
        onInterim?.((finalText + ' ' + interim).trim(), !interim);
      };
      rec.onerror = (event) => {
        errorCode = event?.error || 'unknown';
      };
      rec.onend = finish;

      // stop() first, so whatever was already said still comes back as a result;
      // abort() if Chrome doesn't end the session by itself.
      timers.push(env.setTimeout(() => rec.stop(), maxMs));
      timers.push(
        env.setTimeout(() => {
          try {
            rec.abort();
          } catch {
            /* already ended */
          }
          finish();
        }, maxMs + STOP_GRACE_MS),
      );

      activeRecognition = {
        rec,
        cancel: () => {
          cancelled = true;
          try {
            rec.abort();
          } catch {
            /* already ended */
          }
          finish();
        },
      };

      try {
        rec.start();
      } catch {
        errorCode = 'unknown'; // e.g. InvalidStateError
        finish();
      }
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
    speechTail = run.then(() => wait(GAP_MS));
    return run;
  }

  /**
   * Listen once (see startSession for outcomes). Waits until all speech has ended plus GAP_MS, and keeps
   * waiting if new speech starts during the gap. Calling speak() or cancelListening() meanwhile cancels it.
   */
  async function listen(options = {}) {
    cancelListening();
    const ticket = { cancelled: false };
    pendingListen = ticket;
    for (let tail = speechTail; ; tail = speechTail) {
      await tail;
      if (ticket.cancelled) return { type: 'cancelled' };
      if (tail === speechTail && speaking === 0) break;
    }
    pendingListen = null;
    return startSession(options);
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

  function cancelAll() {
    cancelSpeech();
    cancelListening();
  }

  return {
    loadVoices,
    /** The current voice report (see setReport above). Same object until something changes. */
    voiceReport: () => report,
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
    cancelAll,
    isListening: () => Boolean(activeRecognition),
    canListen: () => Boolean(Recognition),
  };
}
