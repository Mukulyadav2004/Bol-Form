// Branch exp/mic-timing: with ?timing=1, a small panel shows, for the last questions, how long after the end of
// the question the mic was asked to start, when Chrome really captured (the "अब बोलिए" moment), and when the
// person started speaking. Negative numbers: before the question ended (?earlymic). Also in the console.

const ms = (v) => (v === null || v === undefined ? '–' : `${v} ms`);

export default function TimingPanel({ rows }) {
  return (
    <aside className="timing-panel" aria-label="Mic timing" style={{
      position: 'fixed', right: 8, bottom: 8, zIndex: 50, maxWidth: 460, font: '12px/1.4 ui-monospace, monospace',
      background: 'rgba(20,20,20,0.88)', color: '#eee', padding: '8px 10px', borderRadius: 8,
    }}>
      <strong>Mic timing</strong> (from the end of the question)
      <table style={{ borderCollapse: 'collapse', marginTop: 4 }}>
        <thead>
          <tr style={{ textAlign: 'right' }}>
            <th style={{ textAlign: 'left' }}>question</th><th>mic start</th><th>mic open</th><th>speech</th><th>mode</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={5}>No answers yet.</td></tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} style={{ textAlign: 'right' }}>
              <td style={{ textAlign: 'left', maxWidth: 150, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{r.question}</td>
              <td style={{ paddingLeft: 8 }}>{ms(r.questionEndToMicStartMs)}</td>
              <td style={{ paddingLeft: 8 }}>{ms(r.questionEndToMicOpenMs)}</td>
              <td style={{ paddingLeft: 8 }}>{ms(r.questionEndToSpeechStartMs)}</td>
              <td style={{ paddingLeft: 8 }}>{r.early ? 'early' : 'after'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </aside>
  );
}
