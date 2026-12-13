import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createSpeech, pickVoice, pickHindiVoice, pickEnglishVoice, textLang, estimateSpeechMs, splitSentences, cleanForSpeech,
  mapRecognitionError, minSpeechMs, START_TIMEOUT_MS, STUCK_MS,
  MAX_UTTERANCE_MS, VOICE_WAIT_MS, LISTEN_MS, STOP_GRACE_MS, GAP_MS, END_SILENCE_MS, LISTEN_WAIT_CAP_MS, STALE_POLL_MS,
} from './speech.js';
import { FakeSynth, FakeUtterance, FakeRecognition, VOICES } from './speech.fakes.js';

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup({ voices = VOICES, synth = new FakeSynth(voices), recognition = FakeRecognition, ...envExtra } = {}) {
  const env = {
    speechSynthesis: synth,
    SpeechSynthesisUtterance: FakeUtterance,
    SpeechRecognition: recognition,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    now: () => synth.clock,
    ...envExtra,
  };
  return { synth, speech: createSpeech(env) };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.instances = [];
});
afterEach(() => vi.useRealTimers());

// A Mac without the Lekha voice: Chrome lists the system voices first, its Google voices a moment later.
const MAC_SYSTEM = [
  { name: 'Samantha', lang: 'en-US', localService: true },
  { name: 'Rishi', lang: 'en-IN', localService: true },
];
const GOOGLE = [
  { name: 'Google US English', lang: 'en-US', localService: false },
  { name: 'Google हिन्दी', lang: 'hi-IN', localService: false },
];
const LEKHA = { name: 'Lekha', lang: 'hi-IN', localService: true };

describe('voices (T7)', () => {
  it('textLang: any Devanagari is Hindi, everything else English', () => {
    expect(textLang('आपका नाम क्या है?')).toBe('hi-IN');
    expect(textLang('आपने कहा: Ramesh Kumar')).toBe('hi-IN');
    expect(textLang('Is that right?')).toBe('en-IN');
    expect(textLang('')).toBe('en-IN');
  });

  it('Hindi voice: an installed (local) one first, Lekha first among them, then Google हिन्दी, then any hi-*', () => {
    const swara = { name: 'Microsoft Swara Online (Natural) - Hindi (India)', lang: 'hi-IN', localService: false };
    const kalpana = { name: 'Microsoft Kalpana - Hindi (India)', lang: 'hi-IN', localService: true };
    expect(pickHindiVoice([...MAC_SYSTEM, ...GOOGLE, LEKHA]).name).toBe('Lekha'); // even when listed last
    expect(pickHindiVoice([kalpana, LEKHA]).name).toBe('Lekha');
    expect(pickHindiVoice([swara, ...GOOGLE, kalpana]).name).toBe(kalpana.name); // Edge on Windows
    expect(pickHindiVoice([swara, ...MAC_SYSTEM, ...GOOGLE]).name).toBe('Google हिन्दी'); // no local one
    expect(pickHindiVoice([...MAC_SYSTEM, swara]).name).toBe(swara.name);
    expect(pickHindiVoice([{ name: 'Hilda', lang: 'hil-PH', localService: true }, ...MAC_SYSTEM])).toBeNull();
    expect(pickHindiVoice([])).toBeNull();
  });

  it('English voice: en-IN, then the Hindi voice, then any en-*, else the browser default', () => {
    expect(pickEnglishVoice(VOICES).name).toBe('Rishi');
    expect(pickEnglishVoice(GOOGLE).name).toBe('Google हिन्दी');
    expect(pickEnglishVoice([{ name: 'Samantha', lang: 'en-US' }]).name).toBe('Samantha');
    expect(pickEnglishVoice([{ name: 'Amélie', lang: 'fr-CA' }])).toBeNull();
  });

  it('Hindi text never gets a non-Hindi voice', () => {
    expect(pickVoice(VOICES, 'hi-IN').name).toBe('Google हिन्दी');
    expect(pickVoice(VOICES, 'en-IN').name).toBe('Rishi');
    expect(pickVoice(MAC_SYSTEM, 'hi-IN')).toBeNull();
    expect(pickVoice([{ name: 'X', lang: 'fr-FR' }], 'hi-IN')).toBeNull();
  });
});

describe('helpers', () => {
  it('estimateSpeechMs has a floor and the T6 cap', () => {
    expect(estimateSpeechMs('हाँ')).toBe(2500);
    expect(estimateSpeechMs('क'.repeat(500))).toBe(MAX_UTTERANCE_MS);
  });
  it('splitSentences gives one sentence per utterance, without the marks', () => {
    expect(splitSentences('आपने कहा: रमेश कुमार। सही है?')).toEqual(['आपने कहा रमेश कुमार', 'सही है']);
    expect(splitSentences('Date 15.03.1958 is fine. Next?')).toEqual(['Date 15.03.1958 is fine', 'Next']);
    expect(splitSentences('हिंदी या इंग्लिश? Hindi or English?')).toEqual(['हिंदी या इंग्लिश', 'Hindi or English']);
    expect(splitSentences('रुकिए!! ठीक है॥ ... ✅')).toEqual(['रुकिए', 'ठीक है']);
    expect(splitSentences('  ')).toEqual([]);
  });

  it('cleanForSpeech sends no symbol that a voice could read aloud', () => {
    const cases = [
      ['आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है, कुछ भी सेव नहीं होगा', 'आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है कुछ भी सेव नहीं होगा'],
      ['आपने कहा: "रमेश कुमार" (नाम)', 'आपने कहा रमेश कुमार नाम'],
      ['कृपया धीरे-धीरे बोलिए; खाता/अकाउंट', 'कृपया धीरे धीरे बोलिए खाता अकाउंट'],
      ["I didn't hear anything, please speak", "I didn't hear anything please speak"],
      ["'quoted' — dashes – and/or", 'quoted dashes and or'],
      ['₹1,50,000', '150000 rupees'],
      ['रकम: ₹5,000', 'रकम 5000 रुपये'],
      ['1.5 लाख', '1.5 लाख'],
    ];
    for (const [text, spoken] of cases) expect(cleanForSpeech(text), text).toBe(spoken);
    // Nothing but letters, digits, spaces and the two kept marks ever reaches the voice.
    const prompt = 'आपने कहा: नौ, आठ, सात। सही है? (हाँ/नहीं) "OK" — 1,000; ₹ 5 * # @ & % … ✅';
    for (const sentence of splitSentences(prompt)) expect(sentence).toMatch(/^[\p{L}\p{M}\p{N} .']*$/u);
  });
});

describe('speak', () => {
  it('speaks each sentence in turn with the chosen voice and rate 0.9', async () => {
    const { synth, speech } = setup();
    const done = speech.speak('आपने कहा: रमेश कुमार। सही है?');
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['आपने कहा रमेश कुमार']);
    expect(synth.spoken[0]).toMatchObject({ lang: 'hi-IN', rate: 0.9, voice: { name: 'Google हिन्दी' } });
    expect(speech.isSpeaking()).toBe(true);

    synth.finishCurrent();
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['आपने कहा रमेश कुमार', 'सही है']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.isSpeaking()).toBe(false);
  });

  it('uses an English voice for English prompts', async () => {
    const { synth, speech } = setup();
    speech.speak('Is that right?');
    await flush();
    expect(synth.spoken[0]).toMatchObject({ lang: 'en-IN', voice: { name: 'Rishi' } });
  });

  it('picks the voice for each sentence from its own text', async () => {
    const { synth, speech } = setup();
    speech.speak('हिंदी या इंग्लिश? Hindi or English?');
    await flush();
    synth.finishCurrent();
    await flush();
    expect(synth.spoken.map((u) => [u.text, u.lang, u.voice.name])).toEqual([
      ['हिंदी या इंग्लिश', 'hi-IN', 'Google हिन्दी'],
      ['Hindi or English', 'en-IN', 'Rishi'],
    ]);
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

  it("Mac bug: waits for Chrome's Google हिन्दी instead of using the English system voices listed first", async () => {
    const synth = new FakeSynth(MAC_SYSTEM);
    const { speech } = setup({ synth });
    const done = speech.speak('आपका नाम क्या है?');
    await flush();
    expect(synth.spoken).toHaveLength(0); // an English voice would read only the "?"
    synth.loadVoices([...MAC_SYSTEM, ...GOOGLE]);
    await flush();
    expect(synth.spoken[0]).toMatchObject({ text: 'आपका नाम क्या है', lang: 'hi-IN', voice: { name: 'Google हिन्दी' } });
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
  });

  it('speaks Hindi with the installed Lekha rather than the network Google हिन्दी', async () => {
    const { synth, speech } = setup({ voices: [...MAC_SYSTEM, LEKHA, ...GOOGLE] });
    speech.speak('आपका नाम क्या है?');
    await flush();
    expect(synth.spoken[0]).toMatchObject({ lang: 'hi-IN', voice: { name: 'Lekha' } });
    expect(speech.voiceReport().hindi).toEqual({ name: 'Lekha', lang: 'hi-IN', local: true });
  });

  it('uses voices that arrive after the first wait is over', async () => {
    const synth = new FakeSynth(MAC_SYSTEM);
    const { speech } = setup({ synth });
    speech.loadVoices();
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS);
    synth.loadVoices([...MAC_SYSTEM, ...GOOGLE]); // e.g. a slow network
    speech.speak('नमस्ते।');
    await flush();
    expect(synth.spoken[0]).toMatchObject({ lang: 'hi-IN', voice: { name: 'Google हिन्दी' } });
  });

  it('without a Hindi voice, Hindi text is not spoken at all; English text still is', async () => {
    const synth = new FakeSynth(MAC_SYSTEM);
    const { speech } = setup({ synth });
    const done = speech.speak('हिंदी या इंग्लिश? Hindi or English?');
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS);
    expect(synth.spoken.map((u) => [u.text, u.lang, u.voice.name])).toEqual([['Hindi or English', 'en-IN', 'Rishi']]);
    synth.finishCurrent();
    await expect(done).resolves.toBe('no-voice');

    const onlyHindi = speech.speak('आपका नाम क्या है?');
    await expect(onlyHindi).resolves.toBe('no-voice');
    expect(synth.spoken).toHaveLength(1);
  });

  it('reports the voices for the banner and the debug line, and updates when a Hindi voice appears', async () => {
    const synth = new FakeSynth(MAC_SYSTEM);
    const { speech } = setup({ synth });
    const seen = [];
    speech.subscribeVoices((report) => seen.push(report));
    expect(speech.voiceReport()).toMatchObject({ ready: false });

    speech.speak('नमस्ते।');
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS);
    expect(speech.voiceReport()).toMatchObject({
      ready: true, hindi: null, english: { name: 'Rishi', lang: 'en-IN', local: true },
      last: { text: 'नमस्ते', lang: 'hi-IN', voice: null, spoken: false },
    });

    synth.loadVoices([...MAC_SYSTEM, LEKHA]); // installed while the page is open
    expect(speech.voiceReport().hindi).toEqual({ name: 'Lekha', lang: 'hi-IN', local: true });
    expect(seen.at(-1).hindi.name).toBe('Lekha');

    const report = speech.voiceReport();
    synth.loadVoices([...MAC_SYSTEM, LEKHA]);
    expect(speech.voiceReport()).toBe(report); // nothing changed: same object, no re-render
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
    expect(synth.spoken.map((u) => u.text)).toEqual(['पहला', 'दूसरा']);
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
    expect(synth.spoken.map((u) => u.text)).toEqual(['पहला वाक्य']);
  });

  it('a voice that reports an error is dropped; with no other Hindi voice the rest is not spoken, and that is reported', async () => {
    const { synth, speech } = setup();
    synth.behaviour['Google हिन्दी'] = 'error';
    await expect(speech.speak('एक। दो।')).resolves.toBe('no-voice');
    expect(synth.spoken.map((u) => u.text)).toEqual(['एक']); // tried once, never again this session
    expect(speech.voiceReport()).toMatchObject({
      hindi: null, hindiBroken: true, failures: [{ voice: 'Google हिन्दी', reason: 'error synthesis-failed' }],
    });
  });
});

// Second real Chrome test on a Mac: with Lekha first, nothing was heard and no error was shown.
describe('voices that do not play', () => {
  const MAC = [...MAC_SYSTEM, LEKHA, ...GOOGLE];
  const texts = (synth) => synth.spoken.map((u) => `${u.voice?.name}: ${u.text}`);

  it('no start within 1.5 s and an idle engine: the voice is dropped and the sentence is said with the next one', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.behaviour.Lekha = 'drop';
    const done = speech.speak('आपका नाम क्या है? दूसरा वाक्य।');
    await flush();
    expect(texts(synth)).toEqual(['Lekha: आपका नाम क्या है']);
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS);
    expect(texts(synth)).toEqual(['Lekha: आपका नाम क्या है', 'Google हिन्दी: आपका नाम क्या है']);
    expect(synth.cancelCount).toBeGreaterThan(0);
    synth.finishCurrent();
    await flush();
    expect(texts(synth).at(-1)).toBe('Google हिन्दी: दूसरा वाक्य'); // Lekha is not tried again
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.voiceReport()).toMatchObject({
      hindi: { name: 'Google हिन्दी', local: false }, hindiBroken: false, failures: [{ voice: 'Lekha', reason: 'no-start' }],
    });
  });

  it('ending much sooner than the text needs: the voice skipped it, so the next voice says it', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.behaviour.Lekha = 'instant';
    const done = speech.speak('आपका पूरा नाम क्या है?');
    await flush();
    await flush();
    expect(texts(synth)).toEqual(['Lekha: आपका पूरा नाम क्या है', 'Google हिन्दी: आपका पूरा नाम क्या है']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.voiceReport().failures).toEqual([{ voice: 'Lekha', reason: 'too-short' }]);
  });

  it('a real sentence is not mistaken for a skip', async () => {
    const { synth, speech } = setup({ voices: MAC });
    const done = speech.speak('ठीक है।');
    await flush();
    synth.finishCurrent(minSpeechMs('ठीक है'));
    await expect(done).resolves.toBe('end');
    expect(speech.voiceReport().failures).toEqual([]);
  });

  it('a stuck engine (busy, nothing starts for 3 s) is reset and the sentence retried once with the same voice', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.behaviour.Lekha = 'stuck-once';
    const done = speech.speak('नमस्ते।');
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS);
    expect(synth.spoken).toHaveLength(1); // busy: still waiting
    await vi.advanceTimersByTimeAsync(STUCK_MS - START_TIMEOUT_MS + 100);
    expect(synth.resumeCount).toBe(1);
    expect(texts(synth)).toEqual(['Lekha: नमस्ते', 'Lekha: नमस्ते']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.voiceReport().failures).toEqual([]);
  });

  it('stuck twice: the voice is dropped and the next one is used', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.behaviour.Lekha = 'stuck';
    const done = speech.speak('नमस्ते।');
    await vi.advanceTimersByTimeAsync(2 * STUCK_MS + 500);
    expect(texts(synth)).toEqual(['Lekha: नमस्ते', 'Lekha: नमस्ते', 'Google हिन्दी: नमस्ते']);
    synth.finishCurrent();
    await expect(done).resolves.toBe('end');
    expect(speech.voiceReport().failures).toEqual([{ voice: 'Lekha', reason: 'stuck' }]);
  });

  it('every Hindi voice fails: nothing is handed to an English voice, and the banner is told', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.behaviour.Lekha = 'drop';
    synth.behaviour['Google हिन्दी'] = 'instant';
    const done = speech.speak('आपका नाम क्या है?');
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS + 100);
    await expect(done).resolves.toBe('no-voice');
    expect(synth.spoken.every((u) => u.lang === 'hi-IN' && /^(Lekha|Google हिन्दी)$/.test(u.voice.name))).toBe(true);
    expect(speech.voiceReport()).toMatchObject({ hindi: null, hindiBroken: true, last: { spoken: false } });
  });

  it('speech not allowed yet (no tap) blames no voice', async () => {
    const { synth, speech } = setup({ voices: MAC });
    synth.speak = (u) => {
      synth.spoken.push(u);
      u.onerror?.({ error: 'not-allowed' });
    };
    await expect(speech.speak('नमस्ते।')).resolves.toBe('blocked');
    expect(speech.voiceReport().failures).toEqual([]);
  });

  it('prime() clears a stuck engine and un-pauses it before a session', () => {
    const { synth, speech } = setup();
    speech.prime();
    expect(synth.cancelCount).toBe(1);
    expect(synth.resumeCount).toBe(1);
  });
});

describe('mapRecognitionError (PROJECT_CONTEXT §6)', () => {
  it('silence: retry by voice', () => {
    expect(mapRecognitionError('no-speech')).toMatchObject({
      kind: 'no-speech', retry: true, typedFallback: false, message: { hi: 'आवाज़ नहीं आई, कृपया बोलिए।' },
    });
  });
  it('browser and permission problems offer typing', () => {
    expect(mapRecognitionError('network')).toMatchObject({ kind: 'browser', typedFallback: true });
    expect(mapRecognitionError('network').message.hi).toBe('अभी आवाज़ नहीं पहचानी जा रही, कोई बात नहीं।'); // calm; the fix steps are on screen
    expect(mapRecognitionError('network').fix.hi).toMatch(/Chrome या Microsoft Edge/);
    expect(mapRecognitionError('service-not-allowed')).toMatchObject({ kind: 'browser', typedFallback: true });
    expect(mapRecognitionError('not-allowed')).toMatchObject({ kind: 'permission', typedFallback: true });
    expect(mapRecognitionError('audio-capture')).toMatchObject({ kind: 'mic', typedFallback: true });
  });
  it('unknown codes get a generic message', () => {
    expect(mapRecognitionError('bad-grammar')).toMatchObject({ code: 'bad-grammar', kind: 'unknown', retry: true });
  });
});

describe('listen', () => {
  it('configures one short session (T4) and returns the alternatives in order', async () => {
    const { speech } = setup();
    const done = speech.listen({ lang: 'hi-IN' });
    await flush();
    const rec = FakeRecognition.last();
    expect(rec).toMatchObject({ lang: 'hi-IN', continuous: false, interimResults: true, maxAlternatives: 3, started: true });
    expect(speech.isListening()).toBe(true);
    rec.hear(['रमेश कुमार', 'रमेश कुमारी', 'रमेश कुमार']);
    rec.end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['रमेश कुमार', 'रमेश कुमारी'] });
    expect(speech.isListening()).toBe(false);
  });

  it('never reads confidence (CLAUDE.md rule 2): the fake throws if it is touched', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().hear(['हाँ']);
    FakeRecognition.last().end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('feeds the live transcript', async () => {
    const { speech } = setup();
    const seen = [];
    speech.listen({ onInterim: (text, isFinal) => seen.push([text, isFinal]) });
    await flush();
    const rec = FakeRecognition.last();
    rec.hear(['रमेश'], { isFinal: false });
    rec.hear(['रमेश कुमार']);
    expect(seen).toEqual([['रमेश', false], ['रमेश कुमार', true]]);
  });

  it('maps errors', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().fail('not-allowed');
    FakeRecognition.last().end();
    const outcome = await done;
    expect(outcome.type).toBe('error');
    expect(outcome.error).toMatchObject({ code: 'not-allowed', kind: 'permission' });
  });

  it('finishListening() before the mic has opened still ends that listen (a quick push-to-talk tap)', async () => {
    const { speech } = setup();
    const done = speech.listen({ continuous: true });
    speech.finishListening(); // still waiting for the half-duplex gap
    await flush();
    const rec = FakeRecognition.last();
    expect(rec.stopped).toBe(true);
    rec.end();
    expect((await done).type).toBe('error'); // nothing said: silence, not a 60 s open mic
  });

  it("Chrome's own 'aborted' is silence too: listens again without a word", async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().fail('aborted');
    FakeRecognition.last().end();
    expect(FakeRecognition.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(LISTEN_MS + STOP_GRACE_MS);
    expect((await done).error.code).toBe('no-speech');
  });

  it('finishListening() (push-to-talk released) stops the session and keeps what was said', async () => {
    const { speech } = setup();
    const done = speech.listen({ continuous: true });
    await flush();
    const rec = FakeRecognition.last();
    rec.hear(['रमेश कुमार']);
    speech.finishListening();
    expect(rec.stopped).toBe(true);
    rec.end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['रमेश कुमार'] });
  });

  it('silence: listens again without a word until the window is over, then reports no-speech', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().fail('no-speech');
    FakeRecognition.last().end();
    expect(FakeRecognition.instances).toHaveLength(2); // restarted silently, no error yet
    await vi.advanceTimersByTimeAsync(LISTEN_MS + STOP_GRACE_MS);
    expect((await done).error.code).toBe('no-speech');
  });

  it('stops after the window but still returns what was said', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    const rec = FakeRecognition.last();
    await vi.advanceTimersByTimeAsync(LISTEN_MS);
    expect(rec.stopped).toBe(true);
    rec.hear(['मकान नंबर बारह']);
    rec.end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['मकान नंबर बारह'] });
  });

  it('aborts if Chrome never ends the session', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    await vi.advanceTimersByTimeAsync(LISTEN_MS + STOP_GRACE_MS);
    expect(FakeRecognition.last().aborted).toBe(true);
    expect((await done).error.code).toBe('no-speech');
  });

  it('cancelListening resolves as cancelled', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    speech.cancelListening();
    await expect(done).resolves.toEqual({ type: 'cancelled' });
    expect(FakeRecognition.last().aborted).toBe(true);
  });

  it('a new listen() cancels the previous session', async () => {
    const { speech } = setup();
    const first = speech.listen();
    await flush();
    const second = speech.listen();
    await flush();
    await expect(first).resolves.toEqual({ type: 'cancelled' });
    FakeRecognition.last().hear(['हाँ']);
    FakeRecognition.last().end();
    await expect(second).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('reports unsupported browsers and start() failures', async () => {
    const { speech } = setup({ recognition: null });
    expect(speech.canListen()).toBe(false);
    expect((await speech.listen()).error).toMatchObject({ code: 'unsupported', typedFallback: true });

    class Throws extends FakeRecognition {
      start() {
        throw new Error('InvalidStateError');
      }
    }
    const broken = setup({ recognition: Throws }).speech;
    expect((await broken.listen()).error.code).toBe('unknown');
  });
});

// Real test, 29 Nov: quiet speech was missed while Google's own demo heard it. Nothing may be dropped for being
// quiet or short; only validators and the read-back decide.
describe('quiet and short answers', () => {
  it('interim-as-final: words Chrome never made final still count', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().hear(['हाँ'], { isFinal: false }); // a quiet, short हाँ
    FakeRecognition.last().end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('a final result plus words still in progress are joined', async () => {
    const { speech } = setup({ continuous: true });
    const done = speech.listen();
    await flush();
    const rec = FakeRecognition.last();
    rec.hear(['मकान नंबर']);
    rec.hear(['414'], { isFinal: false });
    rec.end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['मकान नंबर 414'] });
  });

  it('the "अब बोलिए" cue (onAudioStart) fires once, when the mic really captures', async () => {
    const { speech } = setup();
    const onAudioStart = vi.fn();
    speech.listen({ onAudioStart });
    await flush();
    expect(onAudioStart).not.toHaveBeenCalled(); // start() alone is not enough
    FakeRecognition.last().fire('audiostart');
    expect(onAudioStart).toHaveBeenCalledTimes(1);
    FakeRecognition.last().end(); // silence: silent restart
    FakeRecognition.last().fire('audiostart');
    expect(onAudioStart).toHaveBeenCalledTimes(1);
  });

  it('without audiostart, the first sound, speech or words also start the cue', async () => {
    const { speech } = setup();
    const onAudioStart = vi.fn();
    speech.listen({ onAudioStart });
    await flush();
    FakeRecognition.last().hear(['हाँ'], { isFinal: false });
    expect(onAudioStart).toHaveBeenCalledTimes(1);
  });

  it('desktop: continuous, and the answer ends 1.8 s after the last words, not at the first pause', async () => {
    const { speech } = setup({ continuous: true });
    const done = speech.listen();
    await flush();
    const rec = FakeRecognition.last();
    expect(rec.continuous).toBe(true);
    rec.hear(['मेरा नाम']);
    await vi.advanceTimersByTimeAsync(END_SILENCE_MS - 100);
    expect(rec.stopped).toBe(false); // a pause mid-answer
    rec.hear(['रमेश कुमार']);
    await vi.advanceTimersByTimeAsync(END_SILENCE_MS - 100);
    expect(rec.stopped).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(rec.stopped).toBe(true);
    rec.end();
    await expect(done).resolves.toEqual({ type: 'result', alternatives: ['मेरा नाम रमेश कुमार'] });
  });

  it('mobile (the default here): one short session, continuous = false', async () => {
    const { speech } = setup();
    speech.listen();
    await flush();
    expect(FakeRecognition.last().continuous).toBe(false);
  });

  it('a real error is not retried', async () => {
    const { speech } = setup();
    const done = speech.listen();
    await flush();
    FakeRecognition.last().fail('audio-capture');
    FakeRecognition.last().end();
    expect((await done).error.code).toBe('audio-capture');
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it('records the event timeline with ms, and logs it to the console with ?debug=1', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { synth, speech } = setup({ debug: true });
    speech.listen({ lang: 'hi-IN' });
    await flush();
    const rec = FakeRecognition.last();
    synth.clock = 250;
    rec.fire('audiostart');
    synth.clock = 900;
    rec.fire('speechstart');
    rec.hear(['हाँ'], { isFinal: false });
    synth.clock = 1400;
    rec.hear(['हाँ']);
    rec.fire('speechend');
    rec.end();
    await flush();
    const events = speech.voiceReport().timeline.map((e) => `${e.ms} ${e.type}${e.detail ? ` ${e.detail}` : ''}`);
    expect(events).toEqual([
      '0 listen hi-IN, continuous=false', '250 audiostart', '900 speechstart', '900 result interim "हाँ"',
      '1400 result final "हाँ"', '1400 speechend', '1400 end',
    ]);
    expect(log).toHaveBeenCalledWith('[listen +250 ms] audiostart');
    log.mockRestore();
  });
});

describe('half-duplex (T5): never listen while speaking', () => {
  // Reviewer's tab freeze: an older speak() still running while the latest speech has already settled.
  // listen() used to re-await the settled tail forever (microtasks only), so no timer could fire.
  it('listen() while an old speak() is still running: finishes, cancels the old speech after the cap', async () => {
    const { synth, speech } = setup({ now: () => Date.now() });
    speech.speak('यह एक पुराना लंबा सवाल है।'); // old speech: keeps running (the fake never ends it by itself)
    await flush();
    expect(synth.queue).toHaveLength(1);
    speech.speak(''); // newer speech that settles at once: the latest tail is already resolved
    const heard = speech.listen();
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeRecognition.instances).toHaveLength(0); // still half-duplex: no mic over the old speech
    const cancels = synth.cancelCount;
    await vi.advanceTimersByTimeAsync(LISTEN_WAIT_CAP_MS);
    expect(synth.cancelCount).toBeGreaterThan(cancels); // the old speech was cancelled
    expect(FakeRecognition.instances).toHaveLength(1); // and the mic opened
    FakeRecognition.last().hear(['हाँ']);
    FakeRecognition.last().end();
    await expect(heard).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('listen() while an old speak() is still running: if it ends before the cap, the mic opens then', async () => {
    const { synth, speech } = setup({ now: () => Date.now() });
    speech.speak('पुराना सवाल।');
    await flush();
    speech.speak('');
    speech.listen();
    await vi.advanceTimersByTimeAsync(500);
    expect(FakeRecognition.instances).toHaveLength(0);
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(STALE_POLL_MS * 2);
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  const TEST_GAP = 300; // the gap as it was on main (GAP_MS is 0 on exp/mic-timing)
  it('listen() opens the mic as soon as speech ends (no gap by default)', async () => {
    const { synth, speech } = setup();
    speech.speak('सही है?');
    speech.listen();
    await flush();
    expect(FakeRecognition.instances).toHaveLength(0); // still speaking
    synth.finishCurrent();
    await flush();
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it('listen() waits for speech to end plus a gap (env.gapMs)', async () => {
    const GAP_MS = TEST_GAP;
    const { synth, speech } = setup({ gapMs: GAP_MS });
    speech.speak('सही है?');
    const heard = speech.listen();
    await flush();
    expect(FakeRecognition.instances).toHaveLength(0); // still speaking

    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(GAP_MS - 1);
    expect(FakeRecognition.instances).toHaveLength(0); // inside the gap
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeRecognition.instances).toHaveLength(1);
    expect(synth.queue).toHaveLength(0);

    FakeRecognition.last().hear(['हाँ']);
    FakeRecognition.last().end();
    await expect(heard).resolves.toEqual({ type: 'result', alternatives: ['हाँ'] });
  });

  it('?earlymic (experiment): the mic starts during the last sentence; what it hears before the end is dropped', async () => {
    const { synth, speech } = setup();
    const onAudioStart = vi.fn();
    let heard = null;
    speech.speak('ठीक है। आपका नाम क्या है?', { onLastSentence: () => (heard = speech.listen({ early: true, onAudioStart })) });
    await flush();
    expect(heard).toBeNull(); // the first sentence: no mic yet
    synth.finishCurrent();
    await flush();
    expect(heard).not.toBeNull(); // the last sentence is being said: the mic starts
    const rec = FakeRecognition.last();
    expect(rec.started).toBe(true);
    rec.fire('audiostart');
    expect(onAudioStart).not.toHaveBeenCalled(); // no "अब बोलिए" while the question is still being said
    rec.hear(['आपका नाम क्या है']); // its own voice
    synth.finishCurrent();
    await flush();
    expect(onAudioStart).toHaveBeenCalledTimes(1);
    rec.hear(['रमेश कुमार']);
    rec.end();
    await expect(heard).resolves.toEqual({ type: 'result', alternatives: ['रमेश कुमार'] });
    expect(speech.voiceReport().timeline.map((e) => e.type)).toContain('questionend');
  });

  it('speak() closes an open mic before talking', async () => {
    const { synth, speech } = setup();
    const heard = speech.listen();
    await flush();
    const rec = FakeRecognition.last();
    expect(rec.started).toBe(true);

    speech.speak('आवाज़ नहीं आई, कृपया बोलिए।');
    expect(rec.aborted).toBe(true);
    await expect(heard).resolves.toEqual({ type: 'cancelled' });
    await flush();
    expect(synth.spoken).toHaveLength(1);
  });

  it('new speech during the gap cancels the waiting listen()', async () => {
    const GAP_MS = TEST_GAP;
    const { synth, speech } = setup({ gapMs: GAP_MS });
    speech.speak('पहला सवाल।');
    const heard = speech.listen();
    await flush();
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(GAP_MS / 2);

    speech.speak('दूसरी बात।'); // the flow changed its mind: the old listen request is stale
    await flush();
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(GAP_MS);
    await expect(heard).resolves.toEqual({ type: 'cancelled' });
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it('ask() speaks the prompt, then listens', async () => {
    const { synth, speech } = setup();
    const answer = speech.ask('आपका नाम क्या है?', { lang: 'hi-IN' });
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['आपका नाम क्या है']);
    expect(FakeRecognition.instances).toHaveLength(0);
    synth.finishCurrent();
    await vi.advanceTimersByTimeAsync(GAP_MS);
    FakeRecognition.last().hear(['रमेश कुमार']);
    FakeRecognition.last().end();
    await expect(answer).resolves.toEqual({ type: 'result', alternatives: ['रमेश कुमार'], spoken: 'end' });
  });

  it('cancelAll stops both sides', async () => {
    const { synth, speech } = setup();
    const spoken = speech.speak('एक लंबी बात।');
    const heard = speech.listen();
    await flush();
    speech.cancelAll();
    await expect(spoken).resolves.toBe('cancelled');
    await vi.advanceTimersByTimeAsync(GAP_MS);
    await expect(heard).resolves.toEqual({ type: 'cancelled' });
    expect(FakeRecognition.instances).toHaveLength(0);
    expect(synth.cancelCount).toBeGreaterThan(0);
  });

  it('still listens when there is no voice to speak with', async () => {
    const { speech } = setup({ voices: [] });
    const answer = speech.ask('नमस्ते।');
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS + GAP_MS);
    expect(FakeRecognition.instances).toHaveLength(1);
    FakeRecognition.last().hear(['हाँ']);
    FakeRecognition.last().end();
    await expect(answer).resolves.toMatchObject({ type: 'result', spoken: 'silent' });
  });
});
