// Speech lab: a developer page for the day-1 Chrome test (docs/TEST_NOTES.md).
// It records raw Web Speech API behaviour so the lexicons in numbers.js / commands.js are built from what
// Chrome actually returns, not from guesses. It is not the product flow:
//  - its only recognition watchdog is a 30 s safety abort, so Chrome's own cut-offs can be measured;
//  - it still keeps half-duplex (no listening while speaking), the same as the app.
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/700.css';
import './lab.css';
import { toBlockCapitals } from '../lib/translit.js';
import { pickHindiVoice, pickEnglishVoice } from '../lib/speech.js';
import { REC_ITEMS, TTS_ITEMS } from './items.js';
import { parseRow } from './parse.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
const STORE_KEY = 'bolform-lab-v1';
const SAFETY_ABORT_MS = 30000;
const TTS_WATCHDOG_MS = 15000;

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- state

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
  } catch {
    return {};
  }
}

const saved = loadSaved();
const state = {
  rec: saved.rec || [],
  tts: saved.tts || [],
  speaker: saved.speaker || { label: 'S1', age: 'under 40', gender: 'F', l1: 'Hindi' },
  env: {},
  voices: [],
  active: null, // the running SpeechRecognition, if any
};

function persist() {
  localStorage.setItem(STORE_KEY, JSON.stringify({ rec: state.rec, tts: state.tts, speaker: state.speaker }));
}

// ---------------------------------------------------------------- small helpers

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
  return node;
}

function scriptOf(text) {
  if (!text) return '—';
  const parts = [];
  if (/[ऀ-ॿ]/.test(text)) parts.push('Deva');
  if (/[A-Za-z]/.test(text)) parts.push('Latin');
  if (/[0-9०-९]/.test(text)) parts.push('digits');
  return parts.join('+') || 'other';
}

const ms = (n) => (n == null ? '—' : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${n} ms`);
const voiceLabel = (v) => `${v.name} (${v.lang}, ${v.localService ? 'local' : 'network'}${v.default ? ', default' : ''})`;

let flashTimer;
function flash(message) {
  $('flash').textContent = message;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => ($('flash').textContent = ''), 6000);
}

// ---------------------------------------------------------------- Step 0: environment

function loadVoices(timeoutMs = 3000) {
  // getVoices() is empty until 'voiceschanged' fires, and on some Linux builds it never fires at all.
  return new Promise((resolve) => {
    if (!synth) return resolve([]);
    const now = synth.getVoices();
    if (now.length) return resolve(now);
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', onChange);
      resolve(synth.getVoices());
    };
    const onChange = () => synth.getVoices().length && done();
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener('voiceschanged', onChange);
  });
}

async function micPermission() {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' });
    status.onchange = () => {
      state.env.micPermission = status.state;
      renderEnv();
    };
    return status.state;
  } catch {
    return 'unknown';
  }
}

async function onDeviceStatus(lang) {
  if (!SR) return '—';
  try {
    if (typeof SR.available === 'function') return await SR.available({ langs: [lang], processLocally: true });
    if (typeof SR.availableOnDevice === 'function') return await SR.availableOnDevice(lang);
    return 'not in this browser version';
  } catch (err) {
    return `error: ${err.message}`;
  }
}

// Each async check gets its own deadline, so one browser API that never answers can't hide the others.
function withDeadline(promise, ms = 5000) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(`no answer after ${ms / 1000} s`), ms))]);
}

function checkEnvironment() {
  const brands = navigator.userAgentData?.brands
    ?.filter((b) => !/not.?a.?brand/i.test(b.brand))
    .map((b) => `${b.brand} ${b.version}`)
    .join(', ');
  state.env = {
    browser: (brands || navigator.userAgent) + (navigator.brave ? ' (Brave: recognition is expected to fail)' : ''),
    platform: navigator.userAgentData?.platform || navigator.platform,
    recognitionApi: window.SpeechRecognition
      ? 'SpeechRecognition'
      : window.webkitSpeechRecognition
        ? 'webkitSpeechRecognition (prefixed)'
        : 'MISSING',
    secureContext: window.isSecureContext ? 'yes' : 'NO: the mic will be blocked',
  };
  renderEnv();

  const fill = (key, promise) =>
    withDeadline(promise).then((value) => {
      state.env[key] = value;
      renderEnv();
    });
  fill('micPermission', micPermission());
  fill('onDeviceHi', onDeviceStatus('hi-IN'));
  fill('onDeviceEn', onDeviceStatus('en-IN'));
  loadVoices().then(showVoices);
}

// Chrome lists the system voices first and adds its Google voices later, so keep listening for changes.
function showVoices(voices = synth ? synth.getVoices() : []) {
  state.voices = voices;
  state.env.voices = voices.length;
  state.env.hindiVoices = voices.filter((v) => /^hi/i.test(v.lang)).map(voiceLabel).join('; ') || 'NONE';
  // The same choice the app makes (speech.js): Hindi text only ever gets a Hindi voice.
  const hindi = pickHindiVoice(voices);
  const english = pickEnglishVoice(voices);
  state.env.appHindiVoice = hindi ? voiceLabel(hindi) : 'NONE: the app will not speak Hindi text';
  state.env.appEnglishVoice = english ? voiceLabel(english) : 'browser default';
  renderEnv();
  renderVoices();
}
synth?.addEventListener('voiceschanged', () => showVoices());

const ENV_LABELS = {
  browser: 'Browser',
  platform: 'Platform',
  recognitionApi: 'Recognition API',
  secureContext: 'Secure context',
  micPermission: 'Mic permission',
  onDeviceHi: 'On-device hi-IN',
  onDeviceEn: 'On-device en-IN',
  voices: 'TTS voices',
  hindiVoices: 'Hindi voices',
  appHindiVoice: 'App speaks Hindi with',
  appEnglishVoice: 'App speaks English with',
};

function renderEnv() {
  $('env-list').replaceChildren(
    ...Object.entries(ENV_LABELS).flatMap(([key, label]) => [el('dt', {}, label), el('dd', {}, String(state.env[key] ?? '…'))]),
  );
}

function renderVoices() {
  $('voice-count').textContent = state.voices.length;
  $('voice-list').replaceChildren(...state.voices.map((v) => el('li', {}, voiceLabel(v))));
  // The app's Hindi voice first, then other Hindi voices, then en-IN, then anything.
  const sorted = [...state.voices].sort((a, b) => rankVoice(a) - rankVoice(b));
  const select = $('voice');
  const previous = select.value;
  select.replaceChildren(...sorted.map((v) => el('option', { value: v.voiceURI }, voiceLabel(v))));
  if (previous && sorted.some((v) => v.voiceURI === previous)) select.value = previous;
}

function rankVoice(v) {
  if (v === pickHindiVoice(state.voices)) return 0; // the app's own choice comes first, so it is the default
  if (/^hi/i.test(v.lang)) return 1;
  if (/^en[-_]IN/i.test(v.lang)) return 2;
  return 3;
}

// ---------------------------------------------------------------- Step 1: TTS

function speak(id, text) {
  if (!synth || !text.trim()) return;
  stopRecognition('abort'); // half-duplex: never speak into an open mic
  const wasBusy = synth.speaking || synth.pending;
  if (wasBusy) synth.cancel();
  // Chrome can drop an utterance queued in the same tick as cancel(), so give it a moment.
  setTimeout(() => sayNow(id, text), wasBusy ? 80 : 0);
}

function sayNow(id, text) {
  const voice = state.voices.find((v) => v.voiceURI === $('voice').value) || null;
  const utterance = new SpeechSynthesisUtterance(text);
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = 'hi-IN';
  }
  utterance.rate = Number($('rate').value) || 0.9;

  const t0 = performance.now();
  let startMs = null;
  let settled = false;
  const finish = (endedBy) => {
    if (settled) return;
    settled = true;
    clearTimeout(watchdog);
    state.tts.push({
      n: (state.tts.at(-1)?.n || 0) + 1,
      at: new Date().toISOString(),
      id,
      text,
      voice: voice ? voice.name : '(browser default)',
      rate: utterance.rate,
      endedBy,
      startMs,
      totalMs: Math.round(performance.now() - t0),
      notes: '',
    });
    persist();
    renderTts();
    $('tts-status').textContent = '';
  };
  const watchdog = setTimeout(() => {
    synth.cancel();
    finish(`watchdog (${TTS_WATCHDOG_MS / 1000} s)`);
  }, TTS_WATCHDOG_MS);

  utterance.onstart = () => {
    startMs = Math.round(performance.now() - t0);
    $('tts-status').textContent = `speaking ${id} with ${voice ? voice.name : 'the browser default voice'}…`;
  };
  utterance.onend = () => finish('onend');
  utterance.onerror = (e) => finish(`error: ${e.error}`);
  synth.speak(utterance);
}

function renderTtsButtons() {
  $('tts-items').replaceChildren(
    ...TTS_ITEMS.map((item) =>
      el(
        'button',
        { type: 'button', class: 'tts-item', onclick: () => speak(item.id, item.text) },
        el('b', {}, item.id),
        el('span', { lang: 'hi' }, item.text),
        el('small', {}, item.check),
      ),
    ),
  );
}

// ---------------------------------------------------------------- Steps 2–5: recognition

const STATUS_TEXT = {
  start: 'listening… speak now',
  audiostart: 'mic open',
  soundstart: 'sound detected',
  speechstart: 'speech detected',
  speechend: 'speech ended, waiting for the result',
  soundend: 'sound ended',
  audioend: 'mic closed',
};

function visibleItems() {
  return $('core-only').checked ? REC_ITEMS.filter((i) => i.core) : REC_ITEMS;
}

function currentItem() {
  return REC_ITEMS.find((i) => i.id === $('item').value) || REC_ITEMS[0];
}

function renderItemSelect() {
  const select = $('item');
  const previous = select.value;
  const groups = new Map();
  for (const item of visibleItems()) {
    if (!groups.has(item.group)) groups.set(item.group, el('optgroup', { label: item.group }));
    groups.get(item.group).append(el('option', { value: item.id }, `${item.id} · ${item.say}`));
  }
  select.replaceChildren(...groups.values());
  if (visibleItems().some((i) => i.id === previous)) select.value = previous;
  renderSayCard();
}

function renderSayCard() {
  const item = currentItem();
  $('say-id').textContent = `${item.id} · ${item.group}`;
  $('say-text').textContent = item.say;
  $('say-note').textContent = item.note || '';
}

function nextItem() {
  const items = visibleItems();
  const index = items.findIndex((i) => i.id === $('item').value);
  if (index >= 0 && index < items.length - 1) {
    $('item').value = items[index + 1].id;
    renderSayCard();
  } else {
    flash('That was the last item in this list.');
  }
}

function setListening(on) {
  $('listen').disabled = on;
  $('rec-status').classList.toggle('status--live', on);
}

function stopRecognition(how) {
  if (state.active) state.active[how]();
}

function listen() {
  if (!SR || state.active) return;
  if (synth && (synth.speaking || synth.pending)) synth.cancel(); // half-duplex

  const item = currentItem();
  const lang = $('lang').value;
  const rec = new SR();
  rec.lang = lang;
  rec.continuous = false; // PROJECT_CONTEXT T4
  rec.interimResults = true; // live transcript only
  rec.maxAlternatives = 3; // do we ever get more than one? That's one of the questions.

  const t0 = performance.now();
  const t = {};
  const mark = (key) => {
    if (t[key] === undefined) t[key] = Math.round(performance.now() - t0);
  };
  const finals = [];
  let interimSeen = false;
  let error = null;
  let errorMessage = '';
  let safetyFired = false;

  for (const type of Object.keys(STATUS_TEXT)) {
    rec.addEventListener(type, () => {
      mark(type);
      $('rec-status').textContent = STATUS_TEXT[type];
    });
  }

  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        mark('final');
        finals[i] = Array.from(result, (alt) => alt.transcript.trim());
      } else {
        mark('firstInterim');
        interimSeen = true;
        interim += result[0].transcript;
      }
    }
    $('live-final').textContent = finals.filter(Boolean).map((alts) => alts[0]).join(' ');
    $('live-interim').textContent = interim;
  };
  rec.onnomatch = () => mark('nomatch');
  rec.onerror = (event) => {
    mark('error');
    error = event.error;
    errorMessage = event.message || '';
  };
  rec.onend = () => {
    mark('end');
    clearTimeout(safety);
    state.active = null;
    setListening(false);

    const results = finals.filter(Boolean);
    // One final result is the norm with continuous=false; if Chrome ever splits it, join the top choices.
    const alts = results.length <= 1 ? results[0] || [] : [results.map((r) => r[0]).join(' ')];
    state.rec.push({
      n: (state.rec.at(-1)?.n || 0) + 1,
      at: new Date().toISOString(),
      speaker: { ...state.speaker },
      lang,
      item: item.id,
      say: item.say,
      alts,
      resultCount: results.length,
      interimSeen,
      error,
      errorMessage,
      safetyFired,
      t,
      ok: '?',
      notes: '',
    });
    persist();
    renderRec();

    $('rec-status').textContent = error ? `ended with error: ${error}` : alts.length ? 'done' : 'ended with no result';
    if ($('auto-next').checked && (alts.length || item.expectsError)) nextItem();
  };

  const safety = setTimeout(() => {
    safetyFired = true;
    rec.abort();
  }, SAFETY_ABORT_MS);

  state.active = rec;
  $('live-final').textContent = '';
  $('live-interim').textContent = '';
  setListening(true);
  $('rec-status').textContent = 'starting…';
  try {
    rec.start();
  } catch (err) {
    clearTimeout(safety);
    state.active = null;
    setListening(false);
    $('rec-status').textContent = `start() threw: ${err.message}`;
  }
}

// ---------------------------------------------------------------- results

const OK_CYCLE = { '?': '✓', '✓': '✗', '✗': '?' };

function resultText(row) {
  if (row.safetyFired) return 'safety abort (30 s)';
  if (row.error) return `error: ${row.error}`;
  return row.alts.length ? `final, ${row.alts.length} alt${row.alts.length > 1 ? 's' : ''}` : 'no result';
}

function speechEndToFinal(row) {
  return row.t.final != null && row.t.speechend != null ? row.t.final - row.t.speechend : null;
}

function notesInput(row) {
  return el('input', {
    type: 'text',
    value: row.notes,
    'aria-label': `Notes for row ${row.n}`,
    oninput: (e) => {
      row.notes = e.target.value;
      persist();
    },
  });
}

function deleteButton(list, row, render) {
  return el(
    'button',
    {
      type: 'button',
      class: 'icon',
      'aria-label': `Delete row ${row.n}`,
      onclick: () => {
        list.splice(list.indexOf(row), 1);
        persist();
        render();
      },
    },
    '✕',
  );
}

function renderRec() {
  $('rec-count').textContent = state.rec.length;
  $('rec-rows').replaceChildren(
    ...[...state.rec].reverse().map((row) => {
      const parsed = parseRow(row, REC_ITEMS);
      return el(
        'tr',
        { class: row.error ? 'row--error' : '' },
        el('td', {}, row.n),
        el('td', {}, row.speaker.label),
        el('td', {}, row.lang),
        el('td', {}, row.item),
        el('td', { lang: 'hi' }, row.say),
        el('td', { lang: 'hi', class: 'heard' }, row.alts[0] || ''),
        el('td', { lang: 'hi' }, row.alts.slice(1).join(' | ')),
        el('td', {}, scriptOf(row.alts[0])),
        el('td', { class: 'caps' }, row.alts[0] ? toBlockCapitals(row.alts[0]) : ''),
        el('td', { class: 'caps' }, parsed.text),
        el('td', { class: `parse-ok parse-ok--${{ '✓': 'yes', '~': 'later', '✗': 'no' }[parsed.ok] || 'none'}` }, parsed.ok),
        el('td', {}, ms(speechEndToFinal(row))),
        el('td', {}, ms(row.t.end)),
        el('td', {}, resultText(row)),
        el(
          'td',
          {},
          el(
            'button',
            {
              type: 'button',
              class: `ok ok--${{ '?': 'unknown', '✓': 'yes', '✗': 'no' }[row.ok]}`,
              title: 'Was alt 1 what was said? Click to change.',
              onclick: () => {
                row.ok = OK_CYCLE[row.ok];
                persist();
                renderRec();
              },
            },
            row.ok,
          ),
        ),
        el('td', {}, notesInput(row)),
        el('td', {}, deleteButton(state.rec, row, renderRec)),
      );
    }),
  );
}

function renderTts() {
  $('tts-count').textContent = state.tts.length;
  $('tts-rows').replaceChildren(
    ...[...state.tts].reverse().map((row) =>
      el(
        'tr',
        {},
        el('td', {}, row.n),
        el('td', {}, row.id),
        el('td', { lang: 'hi' }, row.text),
        el('td', {}, row.voice),
        el('td', {}, row.endedBy),
        el('td', {}, ms(row.startMs)),
        el('td', {}, ms(row.totalMs)),
        el('td', {}, notesInput(row)),
        el('td', {}, deleteButton(state.tts, row, renderTts)),
      ),
    ),
  );
}

const cell = (value) => String(value ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

function toMarkdown() {
  const e = state.env;
  const lines = [
    `### Speech lab run · ${new Date().toLocaleString('en-IN')}`,
    '',
    `- Browser: ${e.browser} · ${e.platform}`,
    `- Recognition API: ${e.recognitionApi} · secure context: ${e.secureContext} · mic: ${e.micPermission}`,
    `- On-device: hi-IN = ${e.onDeviceHi}, en-IN = ${e.onDeviceEn}`,
    `- Voices: ${e.voices} · Hindi: ${e.hindiVoices}`,
    '',
  ];
  if (state.tts.length) {
    lines.push('#### Text-to-speech', '', '| # | Item | Text | Voice | Ended by | Start | Total | Heard |', '|---|---|---|---|---|---|---|---|');
    for (const r of state.tts) {
      lines.push(`| ${r.n} | ${r.id} | ${cell(r.text)} | ${cell(r.voice)} | ${r.endedBy} | ${ms(r.startMs)} | ${ms(r.totalMs)} | ${cell(r.notes)} |`);
    }
    lines.push('');
  }
  if (state.rec.length) {
    lines.push(
      '#### Recognition',
      '',
      '| # | Speaker | Lang | Item | Said | Heard (alt 1) | Other alts | Script | BLOCK CAPS | Parsed | Parse OK | End→final | Total | Result | OK | Notes |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    );
    for (const r of state.rec) {
      const who = `${r.speaker.label} (${r.speaker.age}, ${r.speaker.gender}, ${r.speaker.l1})`;
      const parsed = parseRow(r, REC_ITEMS);
      lines.push(
        `| ${r.n} | ${cell(who)} | ${r.lang} | ${r.item} | ${cell(r.say)} | ${cell(r.alts[0])} | ${cell(r.alts.slice(1).join(' / '))} | ${scriptOf(r.alts[0])} | ${cell(r.alts[0] ? toBlockCapitals(r.alts[0]) : '')} | ${cell(parsed.text)} | ${parsed.ok} | ${ms(speechEndToFinal(r))} | ${ms(r.t.end)} | ${resultText(r)} | ${r.ok} | ${cell(r.notes)} |`,
      );
    }
  }
  return lines.join('\n');
}

async function copyMarkdown() {
  const markdown = toMarkdown();
  try {
    await navigator.clipboard.writeText(markdown);
    $('md-fallback').hidden = true;
    flash('Copied. Paste it into docs/TEST_NOTES.md.');
  } catch {
    const box = $('md-fallback');
    box.hidden = false;
    box.value = markdown;
    box.select();
    flash('The clipboard is blocked here. Copy from the box below.');
  }
}

function downloadJson() {
  const data = {
    exportedAt: new Date().toISOString(),
    env: state.env,
    voices: state.voices.map((v) => ({ name: v.name, lang: v.lang, localService: v.localService, default: v.default })),
    tts: state.tts,
    rec: state.rec,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `speech-lab-${Date.now()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clearAll() {
  if (!confirm('Delete all lab results in this browser?')) return;
  state.rec = [];
  state.tts = [];
  persist();
  renderRec();
  renderTts();
}

// ---------------------------------------------------------------- wiring

function bindSpeaker() {
  const fields = { label: 'sp-label', age: 'sp-age', gender: 'sp-gender', l1: 'sp-l1' };
  for (const [key, id] of Object.entries(fields)) {
    $(id).value = state.speaker[key];
    $(id).addEventListener('input', (e) => {
      state.speaker[key] = e.target.value;
      persist();
    });
  }
}

function init() {
  if (!SR) {
    $('no-api').hidden = false;
    $('listen').disabled = true;
  }
  bindSpeaker();
  renderTtsButtons();
  renderItemSelect();
  renderRec();
  renderTts();
  renderEnv();

  $('env-refresh').addEventListener('click', checkEnvironment);
  $('tts-free').addEventListener('submit', (e) => {
    e.preventDefault();
    speak('free', $('tts-free-text').value);
  });
  $('item').addEventListener('change', renderSayCard);
  $('core-only').addEventListener('change', renderItemSelect);
  $('listen').addEventListener('click', listen);
  $('stop').addEventListener('click', () => stopRecognition('stop'));
  $('abort').addEventListener('click', () => stopRecognition('abort'));
  $('copy-md').addEventListener('click', copyMarkdown);
  $('dl-json').addEventListener('click', downloadJson);
  $('clear').addEventListener('click', clearAll);

  checkEnvironment();
}

init();
