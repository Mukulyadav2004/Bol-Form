import { describe, it, expect } from 'vitest';
import { parseSessionParam, listenSummary, mask, exportFileName, loadSessions, saveSession, deleteSessions, SESSION_STORE_KEY } from './session.js';

function fakeStorage({ broken = false } = {}) {
  const data = new Map();
  return {
    data,
    getItem: (k) => {
      if (broken) throw new Error('SecurityError');
      return data.has(k) ? data.get(k) : null;
    },
    setItem: (k, v) => {
      if (broken) throw new Error('QuotaExceededError');
      data.set(k, v);
    },
    removeItem: (k) => {
      if (broken) throw new Error('SecurityError');
      data.delete(k);
    },
  };
}

describe('research session helpers', () => {
  it('reads the speaker id from ?session=, and nothing else', () => {
    expect(parseSessionParam('?session=S1')).toBe('S1');
    expect(parseSessionParam('?trap=name&session=grandpa_2')).toBe('grandpa_2');
    expect(parseSessionParam('?debug=1')).toBeNull();
    expect(parseSessionParam('?session=<script>')).toBeNull();
    expect(parseSessionParam('?session=')).toBeNull();
  });

  it('summarises a listen: interim and final texts, errors, delays from the end of the question', () => {
    const timeline = [
      { ms: 0, type: 'listen', detail: 'hi-IN, continuous=true' },
      { ms: 5, type: 'start', detail: '' },
      { ms: 40, type: 'audiostart', detail: '' },
      { ms: 900, type: 'speechstart', detail: '' },
      { ms: 1300, type: 'result', detail: 'interim "सीता"' },
      { ms: 2100, type: 'result', detail: 'final "सीता देवी"' },
      { ms: 3900, type: 'stop', detail: '1800 ms after the last words' },
      { ms: 4000, type: 'end', detail: '' },
    ];
    expect(listenSummary(timeline, 300)).toEqual({
      interim: [{ ms: 1600, text: 'सीता' }],
      final: [{ ms: 2400, text: 'सीता देवी' }],
      errors: [],
      restarts: 0,
      questionEndToMicStartMs: 300,
      questionEndToMicOpenMs: 340,
      questionEndToSpeechStartMs: 1200,
      questionEndToFinalMs: 2400,
    });
  });

  it('a silent listen: the error, the restarts, no delays', () => {
    const timeline = [
      { ms: 0, type: 'listen', detail: '' },
      { ms: 7000, type: 'error', detail: 'no-speech' },
      { ms: 7010, type: 'end', detail: '' },
      { ms: 7011, type: 'restart', detail: 'silent' },
      { ms: 9000, type: 'error', detail: 'aborted' },
    ];
    expect(listenSummary(timeline, 300)).toMatchObject({ errors: ['no-speech'], restarts: 1, questionEndToSpeechStartMs: null, questionEndToFinalMs: 7310 });
  });

  it('masks keypad entries, names export files by speaker and date', () => {
    expect(mask('123456789')).toBe('•••••••89');
    expect(mask('ABCDE1234F')).toBe('••••••••4F');
    expect(exportFileName('S1', new Date(2026, 11, 8, 14, 5).getTime())).toBe('S1_2026-12-08_1405.json');
  });

  it('keeps the last 5 sessions, replaces a session by id, and deletes them all', () => {
    const storage = fakeStorage();
    for (let i = 1; i <= 7; i++) saveSession(storage, { id: `S${i}`, turns: [] });
    expect(loadSessions(storage).map((s) => s.id)).toEqual(['S3', 'S4', 'S5', 'S6', 'S7']);
    saveSession(storage, { id: 'S5', turns: [1] });
    expect(loadSessions(storage).map((s) => s.id)).toEqual(['S3', 'S4', 'S6', 'S7', 'S5']);
    expect(deleteSessions(storage)).toBe(true);
    expect(storage.data.has(SESSION_STORE_KEY)).toBe(false);
    expect(loadSessions(storage)).toEqual([]);
  });

  it('never throws when storage is off or full', () => {
    const storage = fakeStorage({ broken: true });
    expect(loadSessions(storage)).toEqual([]);
    expect(saveSession(storage, { id: 'x' })).toBe(false);
    expect(deleteSessions(storage)).toBe(false);
    expect(loadSessions(null)).toEqual([]);
  });
});

describe('the crash-safe copy: merging localStorage and IndexedDB', async () => {
  const { mergeSessions } = await import('./sessionDb.js');
  it('one per id, the copy with more turns, newest 5', () => {
    const ls = [{ id: 'a', startedAt: '1', turns: [1, 2] }, { id: 'b', startedAt: '2', turns: [1] }];
    const db = [{ id: 'a', startedAt: '1', turns: [1, 2, 3] }, { id: 'c', startedAt: '3', turns: [] }];
    expect(mergeSessions(ls, db).map((s) => [s.id, s.turns.length])).toEqual([['a', 3], ['b', 1], ['c', 0]]);
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, startedAt: String(i), turns: [] }));
    expect(mergeSessions(many, []).map((s) => s.id)).toEqual(['s2', 's3', 's4', 's5', 's6']);
  });
  it('never throws without IndexedDB (node)', async () => {
    const { putSessionDb, loadSessionsDb, clearSessionsDb } = await import('./sessionDb.js');
    expect(await putSessionDb({ id: 'x' })).toBe(false);
    expect(await loadSessionsDb()).toEqual([]);
    expect(await clearSessionsDb()).toBe(false);
  });
});
