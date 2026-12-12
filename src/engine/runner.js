// Connects the reducer to speech.js. For each new turn: print if asked, speak, then listen once and
// dispatch what was heard. A newer turn (or stop()) cancels everything the previous one was doing, so a
// button tap or typed answer always wins over an open mic.
//
// Half-duplex (T5) is enforced inside speech.js as well: listen() waits for speech to end plus 300 ms.
// The runner itself has no React in it; useFlowRunner in App wires it to the reducer.

import { listenSummary } from '../lib/session.js';
import { scrubSensitive } from '../lib/privacy.js';

export const PUSH_TO_TALK_MAX_MS = 60_000; // held this long, the answer ends anyway

/**
 * @param {object} deps
 * @param {ReturnType<import('../lib/speech.js').createSpeech>} deps.speech
 * @param {(action: object) => void} deps.dispatch
 * @param {() => void} [deps.print] window.print in the app; it blocks until the print dialog closes
 * @param {(status: { mode: 'idle' | 'speaking' | 'hold' | 'preparing' | 'listening', interim: string }) => void} [deps.onStatus]
 *   'preparing': the mic is opening; 'listening' (the "अब बोलिए" cue) only once it really captures (onaudiostart);
 *   'hold': push-to-talk is on and the question is over: the mic opens only while the button is held
 * @param {() => boolean} [deps.pushToTalk] read at the end of each question
 */
export function createRunner({ speech, dispatch, print = () => {}, onStatus = () => {}, pushToTalk = () => false }) {
  let current = 0;
  let held = null; // push-to-talk: the turn waiting for the button ({ id, lang, questionEnd })

  async function run(turn, lang = 'hi') {
    const id = ++current;
    const live = () => id === current;
    held = null;
    speech.cancelAll();
    onStatus({ mode: 'idle', interim: '' });
    if (!turn) return;

    if (turn.print) {
      print(); // before speaking: Chrome pauses the page while the print dialog is open
      if (!live()) return;
    }

    const text = turn.say?.[lang] ?? turn.say?.hi;
    if (text) {
      onStatus({ mode: 'speaking', interim: '' });
      await speech.speak(text, { lang });
      if (!live()) return;
    }
    const questionEnd = speech.now ? speech.now() : null;

    if (!turn.listen) {
      onStatus({ mode: 'idle', interim: '' });
      return;
    }

    if (pushToTalk()) {
      held = { id, lang: turn.recogLang, questionEnd };
      onStatus({ mode: 'hold', interim: '' });
      return;
    }
    await listenAndDispatch(id, { lang: turn.recogLang }, questionEnd);
  }

  async function listenAndDispatch(id, options, questionEnd) {
    const live = () => id === current;
    // "अब बोलिए" only once the mic really captures: words said before that are lost, so don't invite them.
    onStatus({ mode: 'preparing', interim: '' });
    const heard = await speech.listen({
      ...options,
      onAudioStart: () => live() && onStatus({ mode: 'listening', interim: '' }),
      onInterim: (interim) => live() && onStatus({ mode: 'listening', interim: scrubSensitive(interim).text }), // never show a PAN, OTP…
    });
    if (!live() || heard.type === 'cancelled') return;
    onStatus({ mode: 'idle', interim: '' });
    // For research sessions (?session): interim and final texts, errors and delays from the end of the question.
    const report = questionEnd !== null && speech.voiceReport ? speech.voiceReport() : null;
    const listen = report?.listenStartedAt != null ? { listen: listenSummary(report.timeline, report.listenStartedAt - questionEnd) } : {};
    if (heard.type === 'result') dispatch({ type: 'ANSWER', alternatives: heard.alternatives, via: 'voice', ...listen });
    else dispatch({ type: 'RECOG_ERROR', error: heard.error, ...listen });
  }

  /**
   * Push-to-talk: the button is pressed. Opens the mic for the waiting turn (continuous, so a pause doesn't end
   * the answer); release() ends it. Ignored when no question is waiting (the voice is still speaking, say).
   */
  function press() {
    if (!held || held.id !== current) return;
    const { id, lang, questionEnd } = held;
    held = null;
    listenAndDispatch(id, { lang, continuous: true, maxMs: PUSH_TO_TALK_MAX_MS }, questionEnd);
  }

  /** Push-to-talk: the button is let go. What was said so far is the answer. */
  function release() {
    speech.finishListening?.();
  }

  function stop() {
    current += 1;
    held = null;
    speech.cancelAll();
    onStatus({ mode: 'idle', interim: '' });
  }

  return { run, stop, press, release };
}
