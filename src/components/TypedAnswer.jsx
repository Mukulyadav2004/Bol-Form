import { useEffect, useRef, useState } from 'react';

// Typed fallback (CLAUDE.md rule 6, PROJECT_CONTEXT T12): for staff, judges without a mic, a blocked mic,
// or after repeated silence. A typed answer goes through the same validation and read-back as speech.
const NUMERIC = new Set(['mobile', 'pin', 'amount']);

export default function TypedAnswer({ open, lang, fieldType, dispatch }) {
  const [text, setText] = useState('');
  const input = useRef(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open, fieldType]);

  if (!open) {
    return (
      <button type="button" className="typed-toggle" onClick={() => dispatch({ type: 'OPEN_TYPED' })}>
        ⌨️ <span lang="hi">लिखकर जवाब दें</span> · <span lang="en">Type instead</span>
      </button>
    );
  }

  const submit = (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    dispatch({ type: 'ANSWER', alternatives: [text], via: 'typed' });
    setText('');
  };

  return (
    <form className="typed" onSubmit={submit}>
      <label className="typed__label" htmlFor="typed-answer">
        <span lang="hi">यहाँ लिखिए</span> <span lang="en">Type your answer</span>
      </label>
      <div className="typed__row">
        <input
          id="typed-answer"
          ref={input}
          className="typed__input"
          type="text"
          inputMode={NUMERIC.has(fieldType) ? 'numeric' : 'text'}
          autoComplete="off"
          lang={lang === 'en' ? 'en' : 'hi'}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn btn--primary">
          <span lang="hi">भेजें</span>&nbsp;<span lang="en">Send</span>
        </button>
      </div>
    </form>
  );
}
