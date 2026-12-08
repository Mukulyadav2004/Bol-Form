import { useEffect, useState } from 'react';
import { sessionExport } from '../engine/sessionLog.js';
import { deleteSessions, exportFileName, loadSessions } from '../lib/session.js';
import { clearSessionsDb, loadSessionsDb, mergeSessions } from '../lib/sessionDb.js';

// Research sessions (?session=S1): export the turn log as a JSON file, and delete every trace of it.
// Only shown in a research session; never in demo mode.

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Download one session export as S1_<date>.json. */
export function downloadSession(data) {
  const file = { ...data, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(data.speaker, Date.parse(data.startedAt));
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function DeleteButton({ onDeleted }) {
  const remove = () => {
    if (!window.confirm('Delete all research session data on this device? This cannot be undone.')) return;
    deleteSessions(storage());
    clearSessionsDb();
    onDeleted?.();
  };
  return (
    <button type="button" className="btn btn--small session-tools__delete" onClick={remove}>
      <span className="btn__text">
        <span lang="hi">सारा सेशन डेटा मिटाएँ</span>
        <span lang="en">Delete all session data</span>
      </span>
    </button>
  );
}

/** On the review and done screens: a big Export button for this session, and Delete. */
export function SessionTools({ state, dispatch }) {
  if (!state.session) return null;
  const data = sessionExport(state);
  return (
    <div className="session-tools" role="group" aria-label="Research session">
      <p className="session-tools__note" lang="en">
        Research session <strong>{state.session.speaker}</strong>: {state.session.turns.length} turns logged.
      </p>
      <button type="button" className="btn btn--primary btn--huge" onClick={() => downloadSession(data)}>
        <span className="btn__icon" aria-hidden="true">
          💾
        </span>
        <span className="btn__text">
          <span lang="hi">सेशन एक्सपोर्ट करें</span>
          <span lang="en">Export session</span>
        </span>
      </button>
      <DeleteButton onDeleted={() => dispatch({ type: 'SESSION_DELETE' })} />
    </div>
  );
}

/** On the start screen in session mode: the sessions kept on this device (the last 5), to export or delete. */
export function StoredSessions({ speaker, onDeleted }) {
  const [list, setList] = useState(() => loadSessions(storage()));
  // The IndexedDB copy may have turns that localStorage hadn't written to disk before a crash.
  useEffect(() => {
    let live = true;
    loadSessionsDb().then((db) => live && setList((ls) => mergeSessions(ls, db)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <section className="session-tools session-tools--start" aria-label="Research session">
      <p className="session-tools__note" lang="en">
        Research session mode: speaker <strong>{speaker}</strong>. Every answer is logged on this device until you delete it.
      </p>
      {list.length > 0 && (
        <ul className="session-tools__list">
          {[...list].reverse().map((s) => (
            <li key={s.id}>
              <button type="button" className="btn btn--small" onClick={() => downloadSession(s)}>
                <span className="btn__text" lang="en">
                  Export {s.speaker} · {new Date(s.startedAt).toLocaleString()} · {s.turns.length} turns
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <DeleteButton
        onDeleted={() => {
          setList([]);
          onDeleted?.();
        }}
      />
    </section>
  );
}
