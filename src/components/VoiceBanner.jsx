import { useSyncExternalStore } from 'react';

// What the user and staff see about voices (speech.js voiceReport). Hindi text is never given to an English
// voice, so without a Hindi voice the questions are only on screen: say so, and how to fix it.

/** ?debug=1 in the address bar shows the voice line. */
export const VOICE_DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

/** null, 'missing' (no Hindi voice at all) or 'broken' (Hindi voices exist, but none of them played). */
function useHindiVoiceProblem(speech) {
  return useSyncExternalStore(speech.subscribeVoices, () => {
    const report = speech.voiceReport();
    if (!speech.canSpeak() || !report.ready || report.hindi) return null;
    return report.hindiBroken ? 'broken' : 'missing';
  });
}

const HOW_TO_INSTALL =
  'Mac: System Settings → Accessibility → Spoken Content → Manage Voices → Hindi (Lekha), then reload this page. ' +
  'Chrome\'s own "Google हिन्दी" voice also works, but needs internet.';

/** Shown while the app speaks Hindi (before a language is chosen, and in Hindi mode). Never fail silently. */
export function HindiVoiceBanner({ speech, lang }) {
  const problem = useHindiVoiceProblem(speech);
  if (!problem || lang !== 'hi') return null;
  const text =
    problem === 'broken'
      ? {
          hi: 'हिंदी आवाज़ नहीं चल रही है, इसलिए सवाल बोले नहीं जाएँगे। सवाल स्क्रीन पर पढ़िए।',
          en: `The Hindi voices on this computer did not play (${speech.voiceReport().failures.map((f) => `${f.voice}: ${f.reason}`).join('; ')}). Check the volume, reload the page or restart Chrome. ${HOW_TO_INSTALL}`,
        }
      : {
          hi: 'हिंदी आवाज़ इंस्टॉल नहीं है, इसलिए सवाल बोले नहीं जाएँगे। सवाल स्क्रीन पर पढ़िए।',
          en: `Hindi voice not installed. ${HOW_TO_INSTALL}`,
        };
  return (
    <div className="top-banner" role="alert">
      <span className="top-banner__icon" aria-hidden="true">
        🔇
      </span>
      <div>
        <p lang="hi" className="top-banner__main">
          {text.hi}
        </p>
        <p lang="en" className="top-banner__how">
          {text.en}
        </p>
      </div>
    </div>
  );
}

const voiceName = (voice) => (voice ? `${voice.name} (${voice.lang}, ${voice.local ? 'local' : 'network'})` : 'none');

/** ?debug=1 only (render it when VOICE_DEBUG): voices, the last sentence, and the last listen's event timeline. */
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
          · last [{last.lang}] {last.spoken ? last.voice || 'browser default' : 'NOT SPOKEN (no Hindi voice that plays)'}: “{last.text}”
        </>
      )}
      {report.failures.length > 0 && (
        <> · dropped: {report.failures.map((f) => `✗ ${f.voice} (${f.reason})`).join(', ')}</>
      )}
      {report.timeline.length > 0 && (
        <span className="voice-debug__timeline">
          listen: {report.timeline.map((e) => `+${e.ms}ms ${e.type}${e.detail ? ` ${e.detail}` : ''}`).join(' · ')}
        </span>
      )}
    </p>
  );
}
