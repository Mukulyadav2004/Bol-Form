import { useState } from 'react';

// "🔊 आवाज़ टेस्ट": says one short sentence and shows which voice said it (or why nothing was heard), so a
// silent computer is found before a customer sits down. Uses the same speak() as the app.
const TEST_SENTENCE = 'नमस्ते, क्या आपको मेरी आवाज़ सुनाई दे रही है?';

const RESULT = {
  end: { icon: '✅', hi: 'आवाज़ चल रही है।', en: 'The voice works.' },
  'no-voice': { icon: '❌', hi: 'कोई हिंदी आवाज़ नहीं चली।', en: 'No Hindi voice played.' },
  blocked: { icon: '❌', hi: 'ब्राउज़र ने आवाज़ रोकी, दोबारा दबाइए।', en: 'The browser blocked speech; press again.' },
  silent: { icon: '❌', hi: 'इस ब्राउज़र में कोई आवाज़ नहीं है।', en: 'This browser has no voices.' },
  watchdog: { icon: '⚠️', hi: 'आवाज़ बीच में अटक गई।', en: 'The voice got stuck part-way.' },
};

export default function VoiceTest({ speech }) {
  const [result, setResult] = useState(null); // { running } or { outcome, last, failures }

  const run = async () => {
    speech.prime(); // clear anything stuck from before
    setResult({ running: true });
    const outcome = await speech.speak(TEST_SENTENCE);
    const { last, failures } = speech.voiceReport();
    setResult({ outcome, last, failures });
  };

  const shown = result && !result.running ? RESULT[result.outcome] || RESULT['no-voice'] : null;
  return (
    <div className="voice-test">
      <button type="button" className="btn btn--secondary" onClick={run} disabled={result?.running}>
        <span className="btn__icon" aria-hidden="true">
          🔊
        </span>
        <span className="btn__text">
          <span lang="hi">आवाज़ टेस्ट</span>
          <span lang="en">Test voice</span>
        </span>
      </button>
      {result?.running && (
        <p className="voice-test__result" role="status">
          <span lang="hi">बोल रहा हूँ…</span>
        </p>
      )}
      {shown && (
        <p className="voice-test__result" role="status">
          {shown.icon} <span lang="hi">{shown.hi}</span> <span lang="en">{shown.en}</span>
          {result.last?.spoken && result.last.voice && (
            <span className="voice-test__voice" lang="en">
              {' '}
              Voice: {result.last.voice} ({result.last.local ? 'installed' : 'online'})
            </span>
          )}
          {result.failures.length > 0 && (
            <span className="voice-test__voice" lang="en">
              {' '}
              Did not play: {result.failures.map((f) => `${f.voice} (${f.reason})`).join(', ')}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
