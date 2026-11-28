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
//   T6  one short sentence per utterance, with a length-based watchdog (max ~12 s) that calls cancel()
//   T7  voices load asynchronously: wait for 'voiceschanged', but never forever; prefer hi, then en-IN, then any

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
  },
  'not-allowed': {
    kind: 'permission', retry: false, typed: true,
    hi: 'माइक की अनुमति नहीं है, ऊपर ताले के निशान से अनुमति दीजिए।',
    en: 'The microphone is blocked, allow it from the lock icon in the address bar.',
  },
  network: {
    kind: 'browser', retry: false, typed: true,
    hi: 'इंटरनेट या ब्राउज़र की समस्या है, Chrome या Edge इस्तेमाल करें।',
    en: 'Internet or browser problem, please use Chrome or Edge.',
  },
  'language-not-supported': {
    kind: 'browser', retry: false, typed: true,
    hi: 'यह ब्राउज़र यह भाषा नहीं पहचानता, कृपया लिखकर जवाब दीजिए।',
    en: "This browser can't recognise this language, please type your answer.",
  },
  unsupported: {
    kind: 'browser', retry: false, typed: true,
    hi: 'यह ब्राउज़र आवाज़ नहीं पहचानता, Chrome या Edge इस्तेमाल करें।',
    en: "This browser can't listen, please use Chrome or Edge.",
  },
  unknown: {
    kind: 'unknown', retry: true, typed: true,
    hi: 'कुछ गड़बड़ हुई, कृपया दोबारा बोलिए।', en: 'Something went wrong, please say it again.',
  },
};
// Brave, Opera and Vivaldi expose the API but the service refuses them (PROJECT_CONTEXT T1).
RECOGNITION_ERRORS['service-not-allowed'] = RECOGNITION_ERRORS.network;

/** { code, kind, retry, typedFallback, message: { hi, en } } for a SpeechRecognition error code. */
export function mapRecognitionError(code) {
  const e = RECOGNITION_ERRORS[code] || RECOGNITION_ERRORS.unknown;
  return { code, kind: e.kind, retry: e.retry, typedFallback: e.typed, message: { hi: e.hi, en: e.en } };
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

/** Voice preference (T7): Hindi prompts want a hi voice, then en-IN, then anything; English prompts the reverse. */
export function pickVoice(voices, lang = 'hi') {
  const order = lang === 'en' ? [/^en[-_]IN$/i, /^en\b/i, /^hi\b/i] : [/^hi[-_]IN$/i, /^hi\b/i, /^en[-_]IN$/i];
  for (const pattern of order) {
    const voice = voices.find((v) => pattern.test(v.lang));
    if (voice) return voice;
  }
  return voices[0] || null;
}

/** Watchdog budget for one utterance: generous for its length, never more than MAX_UTTERANCE_MS (T6). */
export function estimateSpeechMs(text, rate = DEFAULT_RATE) {
  return Math.round(Math.min(MAX_UTTERANCE_MS, Math.max(2500, 1500 + (String(text).length * 110) / rate)));
}

/** One sentence per utterance: split after । ? ! or a full stop followed by a space. */
export function splitSentences(text) {
  return String(text ?? '')
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function createSpeech(env) {
  const { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance } = env;
  const wait = (ms) => new Promise((resolve) => env.setTimeout(resolve, ms));

  let voicesPromise = null;
  let generation = 0; // bumped by cancelSpeech(), so a multi-sentence speak() stops between sentences
  let finishCurrent = null; // resolves the utterance in flight
  const alive = new Set(); // Chrome can garbage-collect an utterance mid-speech and never fire onend; keep refs

  function loadVoices(timeoutMs = VOICE_WAIT_MS) {
    if (!synth) return Promise.resolve([]);
    if (!voicesPromise) {
      voicesPromise = new Promise((resolve) => {
        const now = synth.getVoices();
        if (now.length) return resolve(now);
        let timer = null;
        const done = () => {
          env.clearTimeout(timer);
          synth.removeEventListener?.('voiceschanged', onChange);
          resolve(synth.getVoices());
        };
        const onChange = () => synth.getVoices().length && done();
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
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || (lang === 'en' ? 'en-IN' : 'hi-IN');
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
   * Speak text, one sentence per utterance. Never rejects. Resolves to:
   *   'end'       every sentence finished
   *   'watchdog'  a sentence hung and was cancelled (the flow carries on; the text is on screen)
   *   'error'     the synthesizer reported an error
   *   'cancelled' cancelSpeech() was called
   *   'silent'    no synthesizer or no voices: nothing was spoken (headless, some Linux builds)
   */
  async function speakSentences(text, { lang = 'hi', rate = DEFAULT_RATE } = {}) {
    const sentences = splitSentences(text);
    if (!synth || !Utterance || !sentences.length) return 'silent';
    const myGeneration = generation;
    const voices = await loadVoices();
    if (!voices.length) return 'silent';
    if (myGeneration !== generation) return 'cancelled';
    const voice = pickVoice(voices, lang);

    let outcome = 'end';
    for (const sentence of sentences) {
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
  async function ask(prompt, { speakLang = 'hi', rate, ...listenOptions } = {}) {
    const spoken = speak(prompt, { lang: speakLang, rate });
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
