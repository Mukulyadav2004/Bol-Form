// Connects the reducer to speech.js. For each new turn: print if asked, speak, then listen once and
// dispatch what was heard. A newer turn (or stop()) cancels everything the previous one was doing, so a
// button tap or typed answer always wins over an open mic.
//
// Half-duplex (T5) is enforced inside speech.js as well: listen() waits for speech to end plus 300 ms.
// The runner itself has no React in it; useFlowRunner in App wires it to the reducer.

import { listenSummary } from '../lib/session.js';
import { scrubSensitive } from '../lib/privacy.js';

export const PUSH_TO_TALK_MAX_MS = 60_000; // held this long, the answer ends anyway
// Said while the LLM reads an answer, so the silence isn't taken for a hang. The mic stays off until the next question.
// "जी, एक पल…" is said only if the LLM call is still running after this long (a fast reply needs no filler).
export const LLM_FILLER_DELAY_MS = 800;
export const LLM_FILLER = { hi: 'जी, एक पल…', en: 'One moment…' };

/**
 * @param {object} deps
 * @param {ReturnType<import('../lib/speech.js').createSpeech>} deps.speech
 * @param {(action: object) => void} deps.dispatch
 * @param {() => void} [deps.print] window.print in the app; it blocks until the print dialog closes
 * @param {(status: { mode: 'idle' | 'speaking' | 'hold' | 'preparing' | 'listening' | 'thinking', interim: string }) => void} [deps.onStatus]
 *   'preparing': the mic is opening; 'listening' (the "अब बोलिए" cue) only once it really captures (onaudiostart);
 *   'hold': push-to-talk is on and the question is over: the mic opens only while the button is held
 * @param {() => boolean} [deps.pushToTalk] read at the end of each question
 * @param {(action: object) => (null | { promise: Promise<object>, cancel: () => void })} [deps.beforeAnswer]
 *   the LLM step (src/engine/llmRoute.js, wired in App): null to dispatch the answer as it is, or a promise of
 *   the action to dispatch instead. While it runs: a short filler is said, the status is 'thinking', the mic is off.
 */
export function createRunner({ speech, dispatch, print = () => {}, onStatus = () => {}, pushToTalk = () => false, earlyMic = false, onTiming = null, beforeAnswer = null }) {
  let current = 0;
  let held = null; // push-to-talk: the turn waiting for the button ({ id, options, questionEnd, text })
  let lang = 'hi';
  let thinking = null; // the LLM call in progress, cancelled by a newer turn

  /** Dispatch an answer, through the LLM step when it applies. Anything newer (a turn, a tap, stop) wins. */
  async function deliver(id, action) {
    const pending = action.type === 'ANSWER' && beforeAnswer ? beforeAnswer(action) : null;
    if (!pending) {
      // Tagged tier 1 (rules) when an LLM step is wired in, so the Inspector and the session log can tell.
      dispatch(beforeAnswer && action.type === 'ANSWER' && action.tier === undefined ? { ...action, tier: 1 } : action);
      return;
    }
    thinking = pending;
    onStatus({ mode: 'thinking', interim: '' });
    // The filler only if the call is still running after LLM_FILLER_DELAY_MS; then it is finished before going on.
    let filler = Promise.resolve();
    const timer = setTimeout(() => {
      filler = Promise.resolve(speech.speak(LLM_FILLER[lang] ?? LLM_FILLER.hi, { lang })).catch(() => {});
    }, LLM_FILLER_DELAY_MS);
    const next = await pending.promise.catch(() => ({ ...action, tier: 1, llmVerdict: 'error:exception' }));
    clearTimeout(timer);
    await filler;
    if (thinking === pending) thinking = null;
    if (id !== current) return;
    onStatus({ mode: 'idle', interim: '' });
    dispatch(next);
  }

  function cancelThinking() {
    thinking?.cancel();
    thinking = null;
  }

  async function run(turn, turnLang = 'hi') {
    const id = ++current;
    const live = () => id === current;
    lang = turnLang;
    held = null;
    cancelThinking();
    speech.cancelAll();
    onStatus({ mode: 'idle', interim: '' });
    if (!turn) return;

    if (turn.print) {
      print(); // before speaking: Chrome pauses the page while the print dialog is open
      if (!live()) return;
    }

    const ptt = pushToTalk(); // read once per turn
    const listenOptions = { lang: turn.recogLang };
    // ?earlymic (opt-in, against rule 2): the mic starts while the last sentence of the question is being said, so
    // it is already capturing when the question ends; what it hears before then is dropped (speech.js). Never with
    // push-to-talk, where the button opens the mic.
    let early = null;
    const startEarly = earlyMic && turn.listen && !ptt ? () => (early = speech.listen({ ...liveOptions(id, listenOptions), early: true })) : undefined;

    const text = turn.say?.[lang] ?? turn.say?.hi;
    if (text) {
      onStatus({ mode: 'speaking', interim: '' });
      await speech.speak(text, { lang, onLastSentence: startEarly });
      if (!live()) return;
    }
    const questionEnd = speech.now ? speech.now() : null;

    if (!turn.listen) {
      onStatus({ mode: 'idle', interim: '' });
      return;
    }

    if (ptt) {
      held = { id, options: listenOptions, questionEnd, text };
      onStatus({ mode: 'hold', interim: '' });
      return;
    }
    await listenAndDispatch(id, listenOptions, questionEnd, { early, text });
  }

  /** The status callbacks for a listen: "अब बोलिए" only once the mic really captures (onaudiostart). */
  function liveOptions(id, options) {
    const live = () => id === current;
    return {
      ...options,
      onAudioStart: () => {
        mic.on = true;
        if (live()) onStatus({ mode: 'listening', interim: '' });
      },
      onInterim: (interim) => live() && onStatus({ mode: 'listening', interim: scrubSensitive(interim).text }), // never show a PAN, OTP…
    };
  }
  const mic = { on: false };

  async function listenAndDispatch(id, options, questionEnd, { early = null, text = '' } = {}) {
    const live = () => id === current;
    // Words said before the mic really captures are lost, so don't invite them: 'preparing' until then (an early
    // mic may already be capturing).
    if (!early) mic.on = false;
    if (!mic.on) onStatus({ mode: 'preparing', interim: '' });
    const heard = await (early ?? speech.listen(liveOptions(id, options)));
    mic.on = false;
    if (!live() || heard.type === 'cancelled') return;
    onStatus({ mode: 'idle', interim: '' });
    // For research sessions (?session): interim and final texts, errors and delays from the end of the question.
    const report = questionEnd !== null && speech.voiceReport ? speech.voiceReport() : null;
    const listen = report?.listenStartedAt != null ? { listen: listenSummary(report.timeline, report.listenStartedAt - questionEnd) } : {};
    if (onTiming && listen.listen) onTiming({ question: text || '', early: Boolean(early), ...listen.listen });
    if (heard.type === 'result') await deliver(id, { type: 'ANSWER', alternatives: heard.alternatives, via: 'voice', ...listen });
    else dispatch({ type: 'RECOG_ERROR', error: heard.error, ...listen });
  }

  /**
   * Push-to-talk: the button is pressed. Opens the mic for the waiting turn (continuous, so a pause doesn't end
   * the answer); release() ends it. Ignored when no question is waiting (the voice is still speaking, say).
   */
  function press() {
    if (!held || held.id !== current) return;
    const { id, options, questionEnd, text } = held;
    held = null;
    listenAndDispatch(id, { ...options, continuous: true, maxMs: PUSH_TO_TALK_MAX_MS }, questionEnd, { text });
  }

  /** Push-to-talk: the button is let go. What was said so far is the answer. */
  function release() {
    speech.finishListening?.();
  }

  /**
   * An answer that didn't come from the mic (the Inspector's typed transcript): the open mic is closed and the
   * answer goes the same way as a spoken one, LLM step included.
   */
  function answer(action) {
    const id = ++current;
    held = null;
    cancelThinking();
    speech.cancelAll();
    return deliver(id, action);
  }

  function stop() {
    current += 1;
    held = null;
    cancelThinking();
    speech.cancelAll();
    onStatus({ mode: 'idle', interim: '' });
  }

  return { run, stop, press, release, answer };
}
