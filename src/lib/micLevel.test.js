import { describe, it, expect, vi } from 'vitest';
import { levelOf, openMicMeter, stopMicMeters, openMicMeters, GOOD_LEVEL } from './micLevel.js';

function fakes(amplitude = 0.05) {
  const track = { stop: vi.fn() };
  let resolveGum;
  const env = {
    track,
    frames: [],
    mediaDevices: { getUserMedia: vi.fn(() => new Promise((r) => (resolveGum = r))) },
    grant: () => resolveGum({ getTracks: () => [track] }),
    AudioContextClass: class {
      constructor() {
        env.context = this;
        this.close = vi.fn();
        this.resume = vi.fn();
      }
      createMediaStreamSource() {
        return (env.source = { connect: vi.fn(), disconnect: vi.fn() });
      }
      createAnalyser() {
        return { fftSize: 0, getFloatTimeDomainData: (buf) => buf.fill(amplitude) };
      }
    },
    requestFrame: (fn) => env.frames.push(fn),
    cancelFrame: vi.fn(),
  };
  return env;
}

describe('levelOf', () => {
  it('maps loudness to 0..1: silence 0, normal speech about half, loud 1', () => {
    expect(levelOf(new Float32Array(512))).toBe(0);
    expect(levelOf(new Float32Array(512).fill(0.001))).toBeCloseTo(0, 5); // -60 dBFS
    expect(levelOf(new Float32Array(512).fill(0.02))).toBeCloseTo(0.5, 1); // about -34 dBFS
    expect(levelOf(new Float32Array(512).fill(0.5))).toBe(1);
    expect(GOOD_LEVEL).toBe(0.5);
  });
});

describe('openMicMeter', () => {
  it('shows the live level and the peak, and releases the mic completely on stop', async () => {
    const env = fakes(0.05);
    const onLevel = vi.fn();
    const opening = openMicMeter({ onLevel, ...env });
    env.grant();
    const meter = await opening;
    expect(openMicMeters()).toBe(1);
    env.frames.shift()();
    expect(onLevel).toHaveBeenCalledWith(expect.any(Number), expect.any(Number));
    expect(meter.peak()).toBeGreaterThan(0.5);
    expect(env.context.resume).toHaveBeenCalled();
    meter.stop();
    expect(env.track.stop).toHaveBeenCalled();
    expect(env.source.disconnect).toHaveBeenCalled();
    expect(env.context.close).toHaveBeenCalled();
    expect(openMicMeters()).toBe(0);
  });

  it('stopMicMeters() before recognition closes every meter, even one still waiting for permission', async () => {
    const open = fakes();
    const meter = openMicMeter({ ...open });
    open.grant();
    await meter;
    const pending = fakes();
    const late = openMicMeter({ ...pending });
    stopMicMeters();
    expect(openMicMeters()).toBe(0);
    expect(open.track.stop).toHaveBeenCalled();
    pending.grant(); // permission granted after Start was pressed
    await expect(late).resolves.toBeNull();
    expect(pending.track.stop).toHaveBeenCalled();
  });
});
