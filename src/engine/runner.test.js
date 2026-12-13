import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRunner } from './runner.js';
import { createSpeech } from '../lib/speech.js';
import { FakeSynth, FakeUtterance, FakeRecognition, VOICES } from '../lib/speech.fakes.js';
import { initialState, reduce } from './flow.js';
import { FORMS } from '../forms/index.js';

/** A scripted speech object: records calls, resolves listen() with queued outcomes. */
function scriptedSpeech(outcomes = []) {
  const log = [];
  return {
    log,
    speak: vi.fn(async (text, { lang }) => {
      log.push(['speak', text, lang]);
      return 'end';
    }),
    listen: vi.fn(async ({ lang }) => {
      log.push(['listen', lang]);
      return outcomes.shift() ?? { type: 'cancelled' };
    }),
    cancelAll: vi.fn(() => log.push(['cancel'])),
  };
}

const turn = (extra) => ({ id: 1, say: { hi: 'नमस्ते।', en: 'Hello.' }, listen: true, recogLang: 'hi-IN', print: false, ...extra });

describe('runner with a scripted speech object', () => {
  it('LLM step: a slow call (over 800 ms) gets the filler and the "thinking" status; the mic stays off', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['वोटर आईडी है'] }]);
    const dispatch = vi.fn();
    const statuses = [];
    let release;
    const beforeAnswer = vi.fn(() => ({ promise: new Promise((r) => (release = r)), cancel: vi.fn() }));
    const runner = createRunner({ speech, dispatch, beforeAnswer, onStatus: (s) => statuses.push(s.mode) });
    const done = runner.run(turn());
    await vi.waitFor(() => expect(statuses).toContain('thinking'));
    expect(speech.log.filter(([k]) => k === 'speak')).toHaveLength(1); // no filler yet
    await vi.waitFor(() => expect(speech.log).toContainEqual(['speak', 'जी, एक पल…', 'hi']), { timeout: 2000 });
    expect(speech.listen).toHaveBeenCalledTimes(1); // only the answer itself: no listening while thinking
    expect(dispatch).not.toHaveBeenCalled();
    release({ type: 'ANSWER', alternatives: ['option:voter'], tier: 2 });
    await done;
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['option:voter'], tier: 2 });
  });

  it('LLM step: a fast reply (under 800 ms) gets no filler at all', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['वोटर आईडी है'] }]);
    const dispatch = vi.fn();
    const beforeAnswer = () => ({ promise: Promise.resolve({ type: 'ANSWER', alternatives: ['option:voter'], tier: 2 }), cancel: vi.fn() });
    await createRunner({ speech, dispatch, beforeAnswer }).run(turn());
    await new Promise((r) => setTimeout(r, 900));
    expect(speech.log.filter(([k]) => k === 'speak')).toHaveLength(1);
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['option:voter'], tier: 2 });
  });

  it('LLM step: no step for this answer -> dispatched at once, tagged tier 1, no filler', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['हाँ'] }]);
    const dispatch = vi.fn();
    await createRunner({ speech, dispatch, beforeAnswer: () => null }).run(turn());
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['हाँ'], via: 'voice', tier: 1 });
    expect(speech.log.filter(([k]) => k === 'speak')).toHaveLength(1);
  });

  it('LLM step: a newer turn cancels it and its late result is dropped', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['वोटर'] }]);
    const dispatch = vi.fn();
    let release;
    const cancel = vi.fn();
    const runner = createRunner({ speech, dispatch, beforeAnswer: () => ({ promise: new Promise((r) => (release = r)), cancel }) });
    const first = runner.run(turn());
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await runner.run(turn({ id: 2, listen: false }));
    expect(cancel).toHaveBeenCalled();
    release({ type: 'ANSWER', alternatives: ['option:voter'], tier: 2 });
    await first;
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('LLM step: typed answers go through the same step (answer())', async () => {
    const dispatch = vi.fn();
    const beforeAnswer = vi.fn(() => null);
    await createRunner({ speech: scriptedSpeech(), dispatch, beforeAnswer }).answer({ type: 'ANSWER', alternatives: ['खेती'], via: 'voice' });
    expect(beforeAnswer).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['खेती'], via: 'voice' });
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['खेती'], via: 'voice', tier: 1 });
  });

  it('push-to-talk: speaks, then waits for the button; press listens (continuous), release ends it', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['रमेश कुमार'] }]);
    speech.finishListening = vi.fn();
    const dispatch = vi.fn();
    const statuses = [];
    const runner = createRunner({ speech, dispatch, pushToTalk: () => true, onStatus: (s) => statuses.push(s.mode) });
    await runner.run(turn());
    expect(speech.listen).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toBe('hold');
    runner.press();
    expect(speech.listen).toHaveBeenCalledWith(expect.objectContaining({ lang: 'hi-IN', continuous: true }));
    runner.release();
    expect(speech.finishListening).toHaveBeenCalled();
    await vi.waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['रमेश कुमार'], via: 'voice' }));
  });

  it('push-to-talk wins over ?earlymic: no early listen, the button opens the mic', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['हाँ'] }]);
    speech.speak.mockImplementation(async (text, { onLastSentence }) => {
      onLastSentence?.();
      return 'end';
    });
    const runner = createRunner({ speech, dispatch: vi.fn(), pushToTalk: () => true, earlyMic: true });
    await runner.run(turn());
    expect(speech.listen).not.toHaveBeenCalled();
    runner.press();
    expect(speech.listen).toHaveBeenCalledTimes(1);
    expect(speech.listen.mock.calls[0][0].early).toBeUndefined();
  });

  it('push-to-talk: a press with no question waiting, or after a newer turn, does nothing', async () => {
    const speech = scriptedSpeech();
    const runner = createRunner({ speech, dispatch: vi.fn(), pushToTalk: () => true });
    runner.press();
    await runner.run(turn());
    await runner.run(turn({ id: 2, listen: false }));
    runner.press();
    expect(speech.listen).not.toHaveBeenCalled();
  });

  it('speaks in the chosen language, then listens, then dispatches what was heard', async () => {
    const speech = scriptedSpeech([{ type: 'result', alternatives: ['हाँ', 'हां जी'] }]);
    const dispatch = vi.fn();
    await createRunner({ speech, dispatch }).run(turn(), 'en');
    expect(speech.log).toEqual([['cancel'], ['speak', 'Hello.', 'en'], ['listen', 'hi-IN']]);
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['हाँ', 'हां जी'], via: 'voice' });
  });

  it('?earlymic: listens (early) from the last sentence of the question, and listens only once', async () => {
    const log = [];
    const speech = {
      speak: vi.fn(async (text, { onLastSentence }) => {
        log.push('speak');
        onLastSentence?.();
        log.push('spoken');
        return 'end';
      }),
      listen: vi.fn(async (options) => {
        log.push(options.early ? 'listen early' : 'listen');
        return { type: 'result', alternatives: ['हाँ'] };
      }),
      cancelAll: vi.fn(),
    };
    const dispatch = vi.fn();
    await createRunner({ speech, dispatch, earlyMic: true }).run(turn());
    expect(log).toEqual(['speak', 'listen early', 'spoken']);
    expect(dispatch).toHaveBeenCalledWith({ type: 'ANSWER', alternatives: ['हाँ'], via: 'voice' });
    log.length = 0;
    await createRunner({ speech, dispatch }).run(turn()); // off by default: after the question, as on main
    expect(log).toEqual(['speak', 'spoken', 'listen']);
  });

  it('dispatches recognition errors for the reducer to explain', async () => {
    const error = { code: 'no-speech', retry: true };
    const dispatch = vi.fn();
    await createRunner({ speech: scriptedSpeech([{ type: 'error', error }]), dispatch }).run(turn());
    expect(dispatch).toHaveBeenCalledWith({ type: 'RECOG_ERROR', error });
  });

  it('only speaks when the turn does not listen, and only listens when it says nothing', async () => {
    const speech = scriptedSpeech();
    const runner = createRunner({ speech, dispatch: vi.fn() });
    await runner.run(turn({ listen: false }));
    await runner.run(turn({ say: null }));
    expect(speech.log.filter(([kind]) => kind !== 'cancel')).toEqual([['speak', 'नमस्ते।', 'hi'], ['listen', 'hi-IN']]);
  });

  it('prints before speaking', async () => {
    const order = [];
    const speech = scriptedSpeech();
    speech.speak.mockImplementation(async () => order.push('speak'));
    await createRunner({ speech, dispatch: vi.fn(), print: () => order.push('print') }).run(turn({ print: true, listen: false }));
    expect(order).toEqual(['print', 'speak']);
  });

  it('reports speaking, listening (with the live transcript) and idle', async () => {
    const statuses = [];
    const speech = scriptedSpeech();
    speech.listen.mockImplementation(async ({ onInterim, onAudioStart }) => {
      onAudioStart();
      onInterim('रमेश');
      return { type: 'result', alternatives: ['रमेश कुमार'] };
    });
    await createRunner({ speech, dispatch: vi.fn(), onStatus: (s) => statuses.push(s) }).run(turn());
    // "preparing" while the mic opens; the listening cue only once audio really starts
    expect(statuses.map((s) => s.mode)).toEqual(['idle', 'speaking', 'preparing', 'listening', 'listening', 'idle']);
    expect(statuses[4].interim).toBe('रमेश');
  });

  it('drops the result of a turn that a newer turn replaced', async () => {
    let finish;
    const speech = scriptedSpeech();
    speech.listen.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const dispatch = vi.fn();
    const runner = createRunner({ speech, dispatch });
    const first = runner.run(turn());
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    const second = runner.run(turn({ id: 2, listen: false }));
    finish({ type: 'result', alternatives: ['late'] });
    await Promise.all([first, second]);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('cancels everything on stop()', async () => {
    const speech = scriptedSpeech();
    const runner = createRunner({ speech, dispatch: vi.fn() });
    runner.stop();
    expect(speech.cancelAll).toHaveBeenCalled();
  });

  it('does nothing but cancel for a null turn (back to the start screen)', async () => {
    const speech = scriptedSpeech();
    await createRunner({ speech, dispatch: vi.fn() }).run(null);
    expect(speech.log).toEqual([['cancel']]);
  });
});

describe('runner + reducer + real speech.js with browser fakes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('never has the mic open while speaking, through a whole question and answer', async () => {
    const synth = new FakeSynth(VOICES);
    const env = {
      SpeechRecognition: FakeRecognition,
      speechSynthesis: synth,
      SpeechSynthesisUtterance: FakeUtterance,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
      now: () => synth.clock,
    };
    FakeRecognition.instances = [];
    const speech = createSpeech(env);

    let state = initialState({ forms: FORMS });
    const dispatch = (action) => {
      state = reduce(state, action);
    };
    const runner = createRunner({ speech, dispatch });

    dispatch({ type: 'START', now: 0 });
    const running = runner.run(state.turn, state.lang);

    // The language question is spoken; no recognition may exist until it has ended.
    await vi.advanceTimersByTimeAsync(50);
    expect(synth.speaking).toBe(true);
    expect(FakeRecognition.instances).toHaveLength(0);
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(50);
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(400);

    const rec = FakeRecognition.instances.at(-1);
    expect(rec).toBeDefined();
    expect(rec).toMatchObject({ lang: 'hi-IN', continuous: false, interimResults: true, maxAlternatives: 3 });
    expect(synth.speaking).toBe(false);
    rec.hear(['हिंदी']);
    rec.end();
    await running;
    expect(state).toMatchObject({ phase: 'consent', lang: 'hi' });
  });
});
