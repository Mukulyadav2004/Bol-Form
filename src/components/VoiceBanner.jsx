import { useSyncExternalStore } from 'react';

// What the user and staff see about voices (speech.js voiceReport). Hindi text is never given to an English
// voice, so without a Hindi voice the questions are only on screen: say so, and how to fix it.

/** ?debug=1 in the address bar shows the voice line. */
export const VOICE_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

/** True once the voices have loaded and none of them is Hindi. */
function useNoHindiVoice(speech) {
  return useSyncExternalStore(speech.subscribeVoices, () => {
    const report = speech.voiceReport();
    return speech.canSpeak() && report.ready && !report.hindi;
  });
}

/** Shown while the app speaks Hindi (before a language is chosen, and in Hindi mode). */
export function HindiVoiceBanner({ speech, lang }) {
  const missing = useNoHindiVoice(speech);
  if (!missing || lang !== 'hi') return null;
  return (
    <div className="voice-banner" role="alert">
      <span className="voice-banner__icon" aria-hidden="true">
        🔇
      </span>
      <div>
        <p lang="hi" className="voice-banner__main">
          हिंदी आवाज़ इंस्टॉल नहीं है, इसलिए सवाल बोले नहीं जाएँगे। सवाल स्क्रीन पर पढ़िए।
        </p>
        <p lang="en" className="voice-banner__how">
          Hindi voice not installed. Mac: System Settings → Accessibility → Spoken Content → Manage Voices → Hindi
          (Lekha), then reload this page. Chrome&apos;s own &quot;Google हिन्दी&quot; voice also works, but needs internet.
        </p>
      </div>
    </div>
  );
}

const voiceName = (voice) => (voice ? `${voice.name} (${voice.lang}, ${voice.local ? 'local' : 'network'})` : 'none');

/** ?debug=1 only (render it when VOICE_DEBUG): which voice each language gets, and the last sentence. */
export function VoiceDebug({ speech }) {
  const report = useSyncExternalStore(speech.subscribeVoices, speech.voiceReport);
  const last = report.last;
  return (
    <p className="voice-debug" lang="en">
      voices {report.ready ? 'ready' : 'loading…'} · Hindi: {voiceName(report.hindi)} · English:{' '}
      {report.english ? voiceName(report.english) : 'browser default'}
      {last && (
        <>
          {' '}
          · last [{last.lang}] {last.spoken ? last.voice || 'browser default' : 'NOT SPOKEN (no Hindi voice)'}: “{last.text}”
        </>
      )}
    </p>
  );
}
