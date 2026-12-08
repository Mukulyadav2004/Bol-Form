// Connects the reducer to speech.js. For each new turn: print if asked, speak, then listen once and
// dispatch what was heard. A newer turn (or stop()) cancels everything the previous one was doing, so a
// button tap or typed answer always wins over an open mic.
//
// Half-duplex (T5) is enforced inside speech.js as well: listen() waits for speech to end plus 300 ms.
// The runner itself has no React in it; useFlowRunner in App wires it to the reducer.

import { listenSummary } from '../lib/session.js';
import { scrubSensitive } from '../lib/privacy.js';

/**
 * @param {object} deps
 * @param {ReturnType<import('../lib/speech.js').createSpeech>} deps.speech
 * @param {(action: object) => void} deps.dispatch
 * @param {() => void} [deps.print] window.print in the app; it blocks until the print dialog closes
 * @param {(status: { mode: 'idle' | 'speaking' | 'preparing' | 'listening', interim: string }) => void} [deps.onStatus]
 *   'preparing': the mic is opening; 'listening' (the "अब बोलिए" cue) only once it really captures (onaudiostart)
 */
export function createRunner({ speech, dispatch, print = () => {}, onStatus = () => {} }) {
  let current = 0;

  async function run(turn, lang = 'hi') {
    const id = ++current;
    const live = () => id === current;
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

    // "अब बोलिए" only once the mic really captures: words said before that are lost, so don't invite them.
    onStatus({ mode: 'preparing', interim: '' });
    const heard = await speech.listen({
      lang: turn.recogLang,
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

  function stop() {
    current += 1;
    speech.cancelAll();
    onStatus({ mode: 'idle', interim: '' });
  }

  return { run, stop };
}
