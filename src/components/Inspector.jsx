import { useState } from 'react';
import { percentiles } from '../lib/llmInterpret.js';

// Pipeline Inspector drawer (?inspect=1, Ctrl+I, or the 🔍 button). Read-only: it shows what src/engine/inspect.js
// found for each answer. The typed transcript at the top goes in exactly like a Chrome result (via 'voice').

const VERDICT_CLASS = { ACCEPT: 'ok', 'RE-ASK': 'warn', CLARIFY: 'info', HANDOFF: 'bad', BLOCKED_ID: 'bad' };

function Line({ label, children }) {
  if (children === null || children === undefined || children === '' || (Array.isArray(children) && !children.length)) return null;
  return (
    <div className="inspector__line">
      <span className="inspector__label">{label}</span>
      <span className="inspector__value">{children}</span>
    </div>
  );
}

function Row({ row }) {
  if (row.kind === 'error') {
    return (
      <li className="inspector__row">
        <div className="inspector__head">
          <span>{row.fieldId || row.phase}</span>
          <span className={`inspector__verdict inspector__verdict--${VERDICT_CLASS[row.verdict]}`}>{row.verdict}</span>
        </div>
        <Line label="Chrome error">{row.error}</Line>
      </li>
    );
  }
  const v = row.validator;
  return (
    <li className="inspector__row">
      <div className="inspector__head">
        <span>
          {row.fieldId || row.phase}
          {row.step === 'confirm' ? ' · read-back' : ''} · {row.via}
        </span>
        <span className={`inspector__verdict inspector__verdict--${VERDICT_CLASS[row.verdict]}`}>{row.verdict}</span>
        <span className="inspector__ms">{row.ms} ms</span>
      </div>
      <Line label="Tier">
        {row.llm ? (
          <span>
            <span className={`inspector__tier inspector__tier--${row.tier === 2 ? 'llm' : 'rules'}`}>Rules unsure</span>
            {` (${row.llm.reason ?? '?'}) → LLM · ${row.llm.ms} ms${row.llm.evidence ? ` · evidence: "${row.llm.evidence}"` : ''} → ${row.llm.verdict === 'validated' ? 'validated' : row.llm.verdict.startsWith('handoff') ? row.llm.verdict : `rejected (${row.llm.verdict})`}`}
          </span>
        ) : (
          <span className="inspector__tier inspector__tier--rules">Rules</span>
        )}
      </Line>
      <Line label="Heard">{row.raw}</Line>
      <Line label="LLM read">{row.llmReading}</Line>
      {row.alternatives.length > 1 && (
        <Line label="N-best">
          <ol className="inspector__alts">
            {row.alternatives.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </Line>
      )}
      <Line label="Blocked">{row.blocked ? 'a spoken ID number: hidden, not used' : null}</Line>
      <Line label="Command">{row.command}</Line>
      <Line label="Removed">{row.removed?.length ? row.removed.join(' · ') : null}</Line>
      <Line label="Kept">{row.cleaned}</Line>
      <Line label="Correction">{row.correction}</Line>
      <Line label="Range">{row.range}</Line>
      <Line label="Period">{row.period}</Line>
      {v?.readBack && <Line label="Read-back">{v.readBack}</Line>}
      {v && v.ok === true && <Line label="Value">{typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value)}{v.alternative > 1 ? ` (alternative ${v.alternative})` : ''}</Line>}
      <Line label="Printed as">{row.printed}</Line>
      {v && v.ok === false && <Line label="Validator">{`${v.code}: ${v.message}`}</Line>}
    </li>
  );
}

export default function Inspector({ rows, onClose, onTranscript, canSend }) {
  const [text, setText] = useState('');
  const send = (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    onTranscript(text.trim());
    setText('');
  };
  return (
    <aside className="inspector" aria-label="Pipeline inspector">
      <div className="inspector__top">
        <strong>Pipeline inspector</strong>
        <span className="inspector__hint">Ctrl+I</span>
        <button type="button" className="inspector__close" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <form className="inspector__send" onSubmit={send}>
        <input
          type="text"
          lang="hi"
          placeholder="Typed transcript: goes in as if Chrome heard it"
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={!canSend}
        />
        <button type="submit" disabled={!canSend}>
          Send
        </button>
      </form>
      {(() => {
        const stats = percentiles(rows.filter((r) => r.llm).map((r) => r.llm.ms));
        return stats ? <p className="inspector__stats">LLM calls: {stats.n} · p50 {stats.p50} ms · p95 {stats.p95} ms</p> : null;
      })()}
      {!rows.length && <p className="inspector__empty">Each answer shows up here: what Chrome heard, what was removed, what was understood, and the verdict.</p>}
      <ol className="inspector__rows" reversed>
        {[...rows].reverse().map((row, i) => (
          <Row key={rows.length - i} row={row} />
        ))}
      </ol>
    </aside>
  );
}
