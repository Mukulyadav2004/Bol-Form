// The only module that touches the Web Speech API. Everything else (flow engine, UI) talks to the object
// returned by createSpeech(), so a different speech service could replace this file without engine changes.
//
// Browser objects are passed in (createSpeech(env)), which keeps this testable with fakes. In the app,
// use createSpeech(browserSpeechEnv()).
//
// Rules from PROJECT_CONTEXT §4 and CLAUDE.md:
//   T6  one short sentence per utterance, with a length-based watchdog (max ~12 s) that calls cancel()
//   T7  voices load asynchronously: wait for 'voiceschanged', but never forever; prefer hi, then en-IN, then any

export const VOICE_WAIT_MS = 2000;
export const MAX_UTTERANCE_MS = 12000;
export const DEFAULT_RATE = 0.9;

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
  async function speak(text, { lang = 'hi', rate = DEFAULT_RATE } = {}) {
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

  return {
    loadVoices,
    speak,
    cancelSpeech,
    isSpeaking: () => Boolean(finishCurrent),
    canSpeak: () => Boolean(synth && Utterance),
  };
}
