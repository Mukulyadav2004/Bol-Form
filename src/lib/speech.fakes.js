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
    this.resumeCount = 0;
    this.listeners = {};
    this.clock = 0; // ms; finishCurrent() moves it on by how long the sentence takes to say
    // How a voice behaves, by voice name. Default: starts at once, ends on finishCurrent().
    //   'drop'        never starts, and the engine stays idle (a voice that is listed but can't play)
    //   'instant'     starts and ends at once (a voice that skips the text)
    //   'stuck'       the engine says speaking, but it never starts
    //   'stuck-once'  'stuck' the first time, normal after that
    //   'error'       starts, then fails with synthesis-failed
    this.behaviour = {};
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
    this.spoken.push(utterance);
    const name = utterance.voice?.name;
    const mode = this.behaviour[name];
    if (mode === 'stuck-once') delete this.behaviour[name];
    switch (mode) {
      case 'drop':
        return;
      case 'instant':
        utterance.onstart?.();
        utterance.onend?.();
        return;
      case 'stuck':
      case 'stuck-once':
        this.queue.push(utterance);
        return;
      case 'error':
        utterance.onstart?.();
        utterance.onerror?.({ error: 'synthesis-failed' });
        return;
      default:
        this.queue.push(utterance);
        utterance.onstart?.();
    }
  }
  cancel() {
    this.cancelCount += 1;
    const dropped = this.queue;
    this.queue = [];
    dropped.forEach((u) => u.onerror?.({ error: 'interrupted' }));
  }
  resume() {
    this.resumeCount += 1;
  }
  // --- test controls
  finishCurrent(ms) {
    const utterance = this.queue.shift();
    if (!utterance) return undefined;
    this.clock += ms ?? Math.max(800, utterance.text.length * 100);
    utterance.onend?.();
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
    this.results = []; // like Chrome's: one entry per result, a result stays at its index until it is final
    this.cursor = 0;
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
    const index = this.cursor;
    this.results[index] = result;
    if (isFinal) this.cursor += 1;
    this.onresult?.({ resultIndex: index, results: [...this.results] });
  }
  /** Fire a plain event: 'audiostart', 'soundstart', 'speechstart', 'speechend'… */
  fire(type) {
    this[`on${type}`]?.();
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
