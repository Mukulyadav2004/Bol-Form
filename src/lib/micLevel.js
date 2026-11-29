// The mic test on the start screen, and only there: getUserMedia + an analyser for a live level bar. Nothing
// else in the app opens the mic, and recognition must never run while this holds it (an AudioContext next to
// recognition can block the mic, T8), so stopMicMeters() is called before every session starts.

const open = new Set();
let generation = 0; // bumped by stopMicMeters(), so a meter still waiting for permission closes at once

/** 0..1 loudness of time-domain samples: -60 dBFS (silence) -> 0, -10 dBFS (loud, close) -> 1. */
export function levelOf(samples) {
  let sum = 0;
  for (const x of samples) sum += x * x;
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db + 60) / 50));
}

/** Half the bar: normal speech at arm's length should reach this. */
export const GOOD_LEVEL = 0.5;

/**
 * Open the mic and call onLevel(level, peak) on every animation frame. Resolves to { stop(), peak() }, or null
 * if stopMicMeters() was called while permission was pending. Rejects like getUserMedia (NotAllowedError…).
 */
export async function openMicMeter({
  onLevel,
  mediaDevices = globalThis.navigator?.mediaDevices,
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  requestFrame = (fn) => globalThis.requestAnimationFrame(fn),
  cancelFrame = (id) => globalThis.cancelAnimationFrame(id),
} = {}) {
  const myGeneration = generation;
  const stream = await mediaDevices.getUserMedia({ audio: true });
  if (myGeneration !== generation) {
    stream.getTracks().forEach((t) => t.stop());
    return null;
  }
  const context = new AudioContextClass();
  context.resume?.(); // a context made outside a tap starts suspended, and the bar would stay at zero
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);

  let peak = 0;
  let frame = null;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(samples);
    const level = levelOf(samples);
    peak = Math.max(peak, level);
    onLevel?.(level, peak);
    frame = requestFrame(tick);
  };

  const meter = {
    stop() {
      if (stopped) return;
      stopped = true;
      cancelFrame(frame);
      stream.getTracks().forEach((t) => t.stop()); // releases the mic: the browser's mic indicator goes off
      source.disconnect();
      context.close?.();
      open.delete(meter);
    },
    peak: () => peak,
  };
  open.add(meter);
  frame = requestFrame(tick);
  return meter;
}

/** Fully release the mic test before any recognition. Safe to call any time. */
export function stopMicMeters() {
  generation += 1;
  [...open].forEach((meter) => meter.stop());
}

export const openMicMeters = () => open.size;
