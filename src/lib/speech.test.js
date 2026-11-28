import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createSpeech, pickVoice, estimateSpeechMs, splitSentences, MAX_UTTERANCE_MS, VOICE_WAIT_MS } from './speech.js';
import { FakeSynth, FakeUtterance, VOICES } from './speech.fakes.js';

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup({ voices = VOICES, synth = new FakeSynth(voices) } = {}) {
  const env = {
    speechSynthesis: synth,
    SpeechSynthesisUtterance: FakeUtterance,
    SpeechRecognition: null,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
  return { synth, speech: createSpeech(env) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('pickVoice (T7)', () => {
  it('prefers Hindi for Hindi prompts, en-IN for English ones', () => {
    expect(pickVoice(VOICES, 'hi').name).toBe('Google हिन्दी');
    expect(pickVoice(VOICES, 'en').name).toBe('Rishi');
  });
  it('falls back to en-IN, then any voice, then null', () => {
    expect(pickVoice(VOICES.filter((v) => !v.lang.startsWith('hi')), 'hi').name).toBe('Rishi');
    expect(pickVoice([{ name: 'X', lang: 'fr-FR' }], 'hi').name).toBe('X');
    expect(pickVoice([], 'hi')).toBeNull();
  });
});

describe('helpers', () => {
  it('estimateSpeechMs has a floor and the T6 cap', () => {
    expect(estimateSpeechMs('हाँ')).toBe(2500);
    expect(estimateSpeechMs('क'.repeat(500))).toBe(MAX_UTTERANCE_MS);
  });
  it('splitSentences gives one sentence per utterance', () => {
    expect(splitSentences('आपने कहा: रमेश कुमार। सही है?')).toEqual(['आपने कहा: रमेश कुमार।', 'सही है?']);
    expect(splitSentences('Date 15.03.1958 is fine. Next?')).toEqual(['Date 15.03.1958 is fine.', 'Next?']);
    expect(splitSentences('  ')).toEqual([]);
  });
});

describe('speak', () => {
  it('speaks each sentence in turn with the chosen voice and rate 0.9', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('आपने कहा: रमेश कुमार। सही है?');
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['आपने कहा: रमेश कुमार।']);
    expect(synth.spoken[0]).toMatchObject({ lang: 'hi-IN', rate: 0.9, voice: { name: 'Google हिन्दी' } });
    expect(speech.isSpeaking()).toBe(true);

    synth.finishCurrent();
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['आपने कहा: रमेश कुमार।', 'सही है?']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.isSpeaking()).toBe(false);
  });

  it('uses an English voice for English prompts', async () => {
    const { synth, speech } = setup();
    speech.speak('Is that right?', { lang: 'en' });
    await flush();
    expect(synth.spoken[0]).toMatchObject({ lang: 'en-IN', voice: { name: 'Rishi' } });
  });

  it("waits for 'voiceschanged' when voices load late", async () => {
    const synth = new FakeSynth([]);
    const { speech } = setup({ synth });
    const done = speech.speak('नमस्ते।');
    await flush();
    expect(synth.spoken).toHaveLength(0);
    synth.loadVoices(VOICES);
    await flush();
    expect(synth.spoken).toHaveLength(1);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
  });

  it('carries on silently when no voices ever load (headless Chrome)', async () => {
    const { synth, speech } = setup({ voices: [] });
    const done = speech.speak('नमस्ते।');
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS);
    await expect(done).resolves.toBe('silent');
    expect(synth.spoken).toHaveLength(0);
  });

  it('is silent without a synthesizer', async () => {
    const speech = createSpeech({ speechSynthesis: null, SpeechSynthesisUtterance: null, setTimeout, clearTimeout });
    await expect(speech.speak('नमस्ते।')).resolves.toBe('silent');
    expect(speech.canSpeak()).toBe(false);
  });

  it('watchdog cancels a stuck utterance (T6) and reports it', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('सही है?');
    await flush();
    await vi.advanceTimersByTimeAsync(estimateSpeechMs('सही है?'));
    await expect(done).resolves.toBe('watchdog');
    expect(synth.cancelCount).toBe(1);
  });

  it('after a watchdog, the next sentence is still spoken (it is not a user cancel)', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('पहला। दूसरा।');
    await flush();
    await vi.advanceTimersByTimeAsync(estimateSpeechMs('पहला।') + 100);
    expect(synth.spoken.map((u) => u.text)).toEqual(['पहला।', 'दूसरा।']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('watchdog');
  });

  it('cancelSpeech stops between sentences', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('पहला वाक्य। दूसरा वाक्य।');
    await flush();
    speech.cancelSpeech();
    await expect(done).resolves.toBe('cancelled');
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['पहला वाक्य।']);
  });

  it('reports a synthesizer error but still speaks the remaining sentences', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('एक। दो।');
    await flush();
    synth.queue.shift().onerror({ error: 'synthesis-failed' });
    await flush();
    synth.finishCurrent();
    await expect(done).resolves.toBe('error');
    expect(synth.spoken).toHaveLength(2);
  });
});
