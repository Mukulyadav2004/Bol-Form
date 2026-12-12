import { useEffect, useState } from 'react';

// On-screen keypad for numbers that must not be said aloud in a branch (PROJECT_CONTEXT T15): the account
// number, the customer ID, and the PAN. Tapped in, shown on screen, never spoken. What is typed goes through
// the same validator and confirm step as everything else. A physical keyboard works too, for staff.
//
// mode 'digits': up to `maxDigits` digits. mode 'pan': a PAN is 5 letters, 4 digits, 1 letter, so the
// keypad shows letters or digits for the next position by itself and nothing else can be typed.
// Full screen for older hands: big keys, a separate large मिटाएँ, and a full-width ठीक है under the grid.
const DIGIT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PAN_LENGTH = 10;
const panWantsLetter = (position) => position < 5 || position === 9;

function accepts(mode, current, key, maxDigits) {
  if (mode === 'pan') {
    if (current.length >= PAN_LENGTH) return false;
    return panWantsLetter(current.length) ? /^[A-Z]$/.test(key) : /^\d$/.test(key);
  }
  return /^\d$/.test(key) && current.length < maxDigits;
}

function shown(mode, value) {
  if (mode === 'pan') return value.replace(/^(.{5})(.{0,4})(.?)$/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '));
  return value.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export default function Keypad({ lang, onSubmit, mode = 'digits', maxDigits = 18, label }) {
  const [value, setValue] = useState('');
  const ready = mode === 'pan' ? value.length === PAN_LENGTH : value.length > 0;

  const press = (key) => {
    if (key === 'del') setValue((v) => v.slice(0, -1));
    else if (key === 'ok') {
      if (ready) onSubmit(value);
    } else setValue((v) => (accepts(mode, v, key, maxDigits) ? v + key : v));
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement) return;
      const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
      if (key === 'Backspace') setValue((v) => v.slice(0, -1));
      else if (key === 'Enter') {
        event.preventDefault();
        setValue((v) => {
          if (mode === 'pan' ? v.length === PAN_LENGTH : v) onSubmit(v);
          return v;
        });
      } else setValue((v) => (accepts(mode, v, key, maxDigits) ? v + key : v));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSubmit, mode, maxDigits]);

  const letters = mode === 'pan' && value.length < PAN_LENGTH && panWantsLetter(value.length);
  const keys = letters ? [...LETTERS, 'del'] : DIGIT_KEYS;
  const placeholder = mode === 'pan' ? 'A A A A A  0 0 0 0  A' : '— — — —';
  return (
    <div className={`keypad${letters ? ' keypad--letters' : ''}`}>
      <output className="keypad__display" aria-live="polite" aria-label={label || (lang === 'en' ? 'Number' : 'नंबर')}>
        {value ? shown(mode, value) : <span className="keypad__placeholder">{placeholder}</span>}
      </output>
      <p className="keypad__note">
        <span lang="hi">यह नंबर बोला नहीं जाएगा।</span> <span lang="en">This number is never read aloud.</span>
        {mode === 'pan' && (
          <>
            {' '}
            <span lang="hi">{letters ? 'अब अक्षर दबाइए।' : 'अब अंक दबाइए।'}</span>{' '}
            <span lang="en">{letters ? 'Now a letter.' : 'Now a digit.'}</span>
          </>
        )}
      </p>
      <div className="keypad__grid">
        {keys.map((key) =>
          key === 'del' ? (
            <button key={key} type="button" className="keypad__key keypad__key--del" onClick={() => press(key)} aria-label="Delete">
              <span lang="hi">मिटाएँ</span>
              <span aria-hidden="true">⌫</span>
            </button>
          ) : (
            <button key={key} type="button" className="keypad__key" onClick={() => press(key)}>
              {key}
            </button>
          ),
        )}
      </div>
      <button type="button" className="keypad__ok" onClick={() => press('ok')} disabled={!ready}>
        <span lang="hi">ठीक है</span>
        <span aria-hidden="true">✓</span>
        <span lang="en" className="keypad__ok-en">
          OK
        </span>
      </button>
    </div>
  );
}
