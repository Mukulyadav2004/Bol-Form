import { useState } from 'react';
import StartScreen from './components/StartScreen.jsx';

// M1 shell: the start screen renders, which is what `docker compose up` must show.
// The flow engine (src/engine/flow.js) replaces the placeholder below in M3.
export default function App() {
  const [started, setStarted] = useState(false);

  return (
    <div className="app">
      <header className="topbar">
        <span className="topbar__bank">Demo Bank</span>
        <span className="topbar__app">
          Bol-Form · <span lang="hi">बोल-फ़ॉर्म</span>
        </span>
      </header>

      <main className="app__main">
        {started ? (
          <section className="placeholder" role="status">
            <p lang="hi">आवाज़ से फ़ॉर्म भरने वाला हिस्सा अभी बन रहा है।</p>
            <p lang="en">The voice flow is being built (milestone M3).</p>
            <button type="button" className="btn btn--secondary" onClick={() => setStarted(false)}>
              <span lang="hi">वापस</span> <span lang="en">Back</span>
            </button>
          </section>
        ) : (
          <StartScreen onStart={() => setStarted(true)} />
        )}
      </main>

      <footer className="footer">
        <span lang="en">Mock data only. Nothing you say is stored.</span>
        <a href="/lab.html">Speech lab</a>
      </footer>
    </div>
  );
}
