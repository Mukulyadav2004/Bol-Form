import { DEMOS } from '../demo/scripts.js';
import VoiceTest from './VoiceTest.jsx';
import MicTest from './MicTest.jsx';

// IDLE screen (PROJECT_CONTEXT §6.1). The tap on the big button is the user gesture that
// unlocks speechSynthesis (Chrome refuses speak() before one), so it must stay a real button.
// The demo buttons are for anyone without a microphone (T12): scripted answers through the real app.
export default function StartScreen({ onStart, onDemo, speech }) {
  return (
    <section className="start" aria-labelledby="start-title">
      <h1 id="start-title" className="start__hello">
        <span lang="hi">नमस्ते!</span>
      </h1>
      <p className="start__lead">
        <span lang="hi">बोलकर बैंक का फ़ॉर्म भरिए।</span>
        <span lang="en" className="start__lead-en">
          Fill your bank form by speaking.
        </span>
      </p>
      <button type="button" className="btn btn--huge" onClick={onStart} autoFocus>
        <span className="btn__mic" aria-hidden="true">
          🎤
        </span>
        <span className="btn__text">
          <span lang="hi">शुरू करने के लिए दबाइए</span>
          <span lang="en">Tap to start</span>
        </span>
      </button>
      <div className="start__demos">
        {DEMOS.map((demo) => (
          <button key={demo.id} type="button" className="btn btn--secondary" onClick={() => onDemo(demo.id)}>
            <span className="btn__icon" aria-hidden="true">
              🎬
            </span>
            <span className="btn__text">
              <span lang="hi">{demo.label_hi}</span>
              <span lang="en">{demo.label_en}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="start__checks">
        <VoiceTest speech={speech} />
        <MicTest />
      </div>
    </section>
  );
}
