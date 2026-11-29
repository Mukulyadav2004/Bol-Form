import { useEffect, useState } from 'react';

// On-screen keypad for the account number (PROJECT_CONTEXT T15): saying it aloud in a branch is a privacy
// risk, so it is tapped in, shown on screen, and never spoken. The digits go through the same validator
// and confirm step as everything else. A physical keyboard works too, for staff.
const MAX_DIGITS = 18;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];

export default function Keypad({ lang, onSubmit }) {
  const [digits, setDigits] = useState('');

  const press = (key) => {
    if (key === 'del') setDigits((d) => d.slice(0, -1));
    else if (key === 'ok') {
      if (digits) onSubmit(digits);
    } else setDigits((d) => (d.length < MAX_DIGITS ? d + key : d));
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement) return;
      if (/^\d$/.test(event.key)) setDigits((d) => (d.length < MAX_DIGITS ? d + event.key : d));
      else if (event.key === 'Backspace') setDigits((d) => d.slice(0, -1));
      else if (event.key === 'Enter') {
        event.preventDefault();
        setDigits((d) => {
          if (d) onSubmit(d);
          return d;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSubmit]);

  return (
    <div className="keypad">
      <output className="keypad__display" aria-live="polite" aria-label={lang === 'en' ? 'Account number' : 'खाता संख्या'}>
        {digits ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : <span className="keypad__placeholder">— — — —</span>}
      </output>
      <p className="keypad__note">
        <span lang="hi">यह नंबर बोला नहीं जाएगा।</span> <span lang="en">This number is never read aloud.</span>
      </p>
      <div className="keypad__grid">
        {KEYS.map((key) => {
          if (key === 'del') {
            return (
              <button key={key} type="button" className="keypad__key keypad__key--del" onClick={() => press(key)} aria-label="Delete">
                ⌫
              </button>
            );
          }
          if (key === 'ok') {
            return (
              <button key={key} type="button" className="keypad__key keypad__key--ok" onClick={() => press(key)} disabled={!digits}>
                <span lang="hi">ठीक</span>
                <span lang="en">OK</span>
              </button>
            );
          }
          return (
            <button key={key} type="button" className="keypad__key" onClick={() => press(key)}>
              {key}
            </button>
          );
        })}
      </div>
    </div>
  );
}
