// Test doubles for the Web Speech API, used by speech.test.js (not shipped: nothing in the app imports this).

export class FakeUtterance {
  constructor(text) {
    this.text = text;
  }
}

export class FakeSynth {
  constructor(voices = []) {
    this.voices = voices;
    this.queue = []; // utterances spoken and not yet finished
    this.spoken = []; // every utterance ever passed to speak()
    this.cancelCount = 0;
    this.listeners = {};
  }
  get speaking() {
    return this.queue.length > 0;
  }
  get pending() {
    return false;
  }
  getVoices() {
    return this.voices;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  removeEventListener(type, fn) {
    this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
  }
  speak(utterance) {
    this.queue.push(utterance);
    this.spoken.push(utterance);
  }
  cancel() {
    this.cancelCount += 1;
    const dropped = this.queue;
    this.queue = [];
    dropped.forEach((u) => u.onerror?.({ error: 'interrupted' }));
  }
  // --- test controls
  finishCurrent() {
    const utterance = this.queue.shift();
    utterance?.onend?.();
    return utterance;
  }
  loadVoices(voices) {
    this.voices = voices;
    (this.listeners.voiceschanged || []).forEach((fn) => fn());
  }
}

export class FakeRecognition {
  static instances = [];
  static last() {
    return FakeRecognition.instances.at(-1);
  }
  constructor() {
    this.started = false;
    this.stopped = false;
    this.aborted = false;
    FakeRecognition.instances.push(this);
  }
  start() {
    if (this.started) throw new Error('InvalidStateError: recognition has already started');
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.aborted = true;
    this.onerror?.({ error: 'aborted' });
    this.onend?.();
  }
  // --- test controls
  hear(alternatives, { isFinal = true } = {}) {
    const trap = (transcript) =>
      Object.defineProperty({ transcript }, 'confidence', {
        get() {
          throw new Error('confidence must never be read (CLAUDE.md rule 2)');
        },
      });
    const result = Object.assign(alternatives.map(trap), { isFinal });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
  fail(code) {
    this.onerror?.({ error: code });
  }
  end() {
    this.onend?.();
  }
}

export const VOICES = [
  { name: 'Samantha', lang: 'en-US' },
  { name: 'Rishi', lang: 'en-IN' },
  { name: 'Google हिन्दी', lang: 'hi-IN' },
];
