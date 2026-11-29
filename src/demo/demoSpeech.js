// Demo mode's only trick: a speech object that speaks for real but, while a demo runs, "hears" the next
// scripted answer instead of opening the microphone. The runner and the reducer can't tell the difference.
// Outside a demo, every call goes straight to the real speech object.
import { stepOf } from './scripts.js';
import { mapRecognitionError } from '../lib/speech.js';

export const DEMO_LEAD_MS = 900; // "listening" before the answer starts to appear
export const DEMO_TYPE_MS = 1100; // the answer appears word by word in the live transcript over this long
export const DEMO_AFTER_MS = 400; // the whole answer stays visible this long before it is handed over
export const DEMO_KEYPAD_MS = 1500; // pause before the account number is "typed" on the keypad

/**
 * withDemo(speech, { setTimeout, clearTimeout }) -> speech, plus speech.demo:
 *   start(steps, { onStep, onEnd })   begin a demo; onStep(step, index, total) when an answer is given
 *   stop()                            end it (also called by itself after the last step); until clear(), listen()
 *                                     reports silence instead of opening the real mic
 *   clear()                           a real session starts: listen() uses the mic again
 *   active()                          a demo is running
 *   peek()                            the next step ({ say } or { keypad }), or null
 *   take()                            give the next step (onStep is called); ends the demo after the last one
 */
export function withDemo(speech, timers = globalThis) {
  let steps = [];
  let index = 0;
  let hooks = {};
  let running = false;
  let afterScript = false; // the script is over, but this session is still the demo's: no real mic
  let listening = 0; // bumped to cancel a scripted listen in progress

  const wait = (ms, ticket) =>
    new Promise((resolve) => timers.setTimeout(() => resolve(ticket === listening), ms));

  const demo = {
    start(list, callbacks = {}) {
      steps = list.map(stepOf);
      index = 0;
      hooks = callbacks;
      running = steps.length > 0;
      afterScript = false;
    },
    stop() {
      afterScript = true;
      if (!running) return;
      running = false;
      listening += 1;
      hooks.onEnd?.();
    },
    active: () => running,
    /** A real session starts: the mic may be used again. */
    clear: () => {
      afterScript = false;
    },
    peek: () => (running ? steps[index] ?? null : null),
    take() {
      const step = demo.peek();
      if (!step) return null;
      index += 1;
      hooks.onStep?.(step, index, steps.length);
      if (index >= steps.length) demo.stop();
      return step;
    },
  };

  /** Hear the next scripted answer: "listening", then the words appear one by one, then the result. */
  async function listen(options = {}) {
    if (!demo.peek()?.say) {
      // After the script (the demo's printed screen), never open the real mic: that would ask a judge without a
      // microphone for permission. Silence is what the flow expects there.
      if (afterScript) return { type: 'error', error: mapRecognitionError('no-speech') };
      return speech.listen(options); // no demo, or the script has no spoken answer here
    }
    speech.cancelListening();
    options.onAudioStart?.(); // no real mic to wait for
    const ticket = ++listening;
    if (!(await wait(DEMO_LEAD_MS, ticket))) return { type: 'cancelled' };
    const words = demo.peek().say.split(/\s+/);
    for (let n = 1; n <= words.length; n++) {
      options.onInterim?.(words.slice(0, n).join(' '), n === words.length);
      if (!(await wait(DEMO_TYPE_MS / words.length, ticket))) return { type: 'cancelled' };
    }
    if (!(await wait(DEMO_AFTER_MS, ticket))) return { type: 'cancelled' };
    // Taken only now: an interrupted answer (a tap, a new turn) is given again at the next listen.
    return { type: 'result', alternatives: [demo.take().say] };
  }

  const cancelListening = () => {
    listening += 1;
    speech.cancelListening();
  };

  return {
    ...speech,
    listen,
    cancelListening,
    cancelAll: () => {
      speech.cancelSpeech();
      cancelListening();
    },
    ask: async (prompt, { rate, ...listenOptions } = {}) => {
      const spoken = speech.speak(prompt, { rate });
      await spoken;
      const heard = await listen(listenOptions);
      return { ...heard, spoken: await spoken };
    },
    demo,
  };
}
