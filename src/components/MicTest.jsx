import { useEffect, useRef, useState } from 'react';
import { openMicMeter, stopMicMeters, GOOD_LEVEL } from '../lib/micLevel.js';

// "🎤 माइक टेस्ट" (start screen only): a big live level bar to check the mic picks up a normal voice. It holds
// the mic, so it stops by itself after TEST_MS, when the screen changes, and before any session starts.
const TEST_MS = 10000;

const PROBLEMS = {
  NotAllowedError: { hi: 'माइक की अनुमति नहीं मिली।', en: 'Microphone permission was refused: allow it from the icon in the address bar.' },
  NotFoundError: { hi: 'कोई माइक नहीं मिला।', en: 'No microphone was found.' },
};

export default function MicTest() {
  const [state, setState] = useState({ mode: 'off' }); // off | asking | on | done | error
  const [level, setLevel] = useState({ now: 0, peak: 0 });
  const meter = useRef(null);
  const timer = useRef(null);

  const stop = () => {
    clearTimeout(timer.current);
    const peak = meter.current?.peak() ?? 0;
    meter.current?.stop();
    meter.current = null;
    setState((s) => (s.mode === 'on' ? { mode: 'done', peak } : s));
  };

  const start = async () => {
    setLevel({ now: 0, peak: 0 });
    setState({ mode: 'asking' });
    try {
      const m = await openMicMeter({ onLevel: (now, peak) => setLevel({ now, peak }) });
      if (!m) return setState({ mode: 'off' }); // closed while waiting (a session started)
      meter.current = m;
      setState({ mode: 'on' });
      timer.current = setTimeout(stop, TEST_MS);
    } catch (err) {
      setState({ mode: 'error', problem: PROBLEMS[err?.name] || { hi: 'माइक नहीं खुल सका।', en: `The microphone could not be opened (${err?.name || err}).` } });
    }
  };

  // Leaving the start screen always releases the mic.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopMicMeters();
    },
    [],
  );

  const on = state.mode === 'on';
  return (
    <div className="mic-test">
      <button type="button" className="btn btn--secondary" onClick={on ? stop : start} disabled={state.mode === 'asking'}>
        <span className="btn__icon" aria-hidden="true">
          🎤
        </span>
        <span className="btn__text">
          <span lang="hi">{on ? 'टेस्ट रोकें' : 'माइक टेस्ट'}</span>
          <span lang="en">{on ? 'Stop the test' : 'Mic test'}</span>
        </span>
      </button>

      {on && (
        <div className="mic-test__panel" role="status">
          <p className="mic-test__ask">
            <span lang="hi">बोलिए… हरी पट्टी आधी तक जानी चाहिए।</span>{' '}
            <span lang="en">Speak… the green bar should reach halfway.</span>
          </p>
          <div className="mic-test__bar" aria-label={`Level ${Math.round(level.now * 100)}%`}>
            <div className="mic-test__fill" style={{ width: `${Math.round(level.now * 100)}%` }} />
            <div className="mic-test__peak" style={{ left: `${Math.round(level.peak * 100)}%` }} />
            <div className="mic-test__half" style={{ left: `${GOOD_LEVEL * 100}%` }} />
          </div>
        </div>
      )}

      {state.mode === 'done' && (
        <p className="mic-test__result" role="status">
          {state.peak >= GOOD_LEVEL ? (
            <>
              ✅ <span lang="hi">माइक ठीक है।</span> <span lang="en">The mic picks you up well.</span>
            </>
          ) : (
            <>
              ⚠️ <span lang="hi">आवाज़ धीमी आ रही है। माइक पास रखिए।</span>{' '}
              <span lang="en" className="mic-test__how">
                The voice is coming in quietly (peak {Math.round(state.peak * 100)}%). Move closer, or raise the input
                volume: Mac: System Settings → Sound → Input → Input volume; Windows: Settings → System → Sound → Input.
              </span>
            </>
          )}
        </p>
      )}
      {state.mode === 'error' && (
        <p className="mic-test__result" role="alert">
          ❌ <span lang="hi">{state.problem.hi}</span> <span lang="en">{state.problem.en}</span>
        </p>
      )}
    </div>
  );
}
