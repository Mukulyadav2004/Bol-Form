import { LANGUAGES, currentField } from '../engine/flow.js';

// Every voice step also has big buttons (CLAUDE.md rule 6). They dispatch the same actions the voice
// answers turn into, so the flow can't tell a tap from a spoken हाँ.

function Label({ hi, en, lang, icon }) {
  const [main, sub] = lang === 'en' ? [en, hi] : [hi, en];
  return (
    <>
      {icon && (
        <span className="btn__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="btn__text">
        <span lang={lang === 'en' ? 'en' : 'hi'}>{main}</span>
        {sub !== main && <span lang={lang === 'en' ? 'hi' : 'en'}>{sub}</span>}
      </span>
    </>
  );
}

function Btn({ onClick, kind = 'secondary', ...label }) {
  return (
    <button type="button" className={`btn btn--${kind}`} onClick={onClick}>
      <Label {...label} />
    </button>
  );
}

export default function AnswerButtons({ state, status, dispatch }) {
  const { phase, step, lang } = state;
  const command = (type) => () => dispatch({ type: 'COMMAND', command: { type } });
  const field = phase === 'field' ? currentField(state) : null;
  const micIdle = status.mode === 'idle' && phase !== 'idle' && !(field?.type === 'keypad' && step === 'ask');

  let main = null;
  if (phase === 'language') {
    main = LANGUAGES.map((l) => (
      <Btn key={l.id} kind="primary" hi={l.label_hi} en={l.label_en} lang={l.id} onClick={() => dispatch({ type: 'SET_LANG', lang: l.id })} />
    ));
  } else if (phase === 'consent' || (phase === 'field' && step === 'confirm')) {
    main = (
      <>
        {phase === 'consent' ? (
          <Btn kind="yes" icon="✔" hi="हाँ, आगे बढ़ें" en="Yes, continue" lang={lang} onClick={() => dispatch({ type: 'YES' })} />
        ) : (
          <Btn kind="yes" icon="✔" hi="हाँ, सही है" en="Yes, correct" lang={lang} onClick={() => dispatch({ type: 'YES' })} />
        )}
        <Btn kind="no" icon="✘" hi="नहीं" en="No" lang={lang} onClick={() => dispatch({ type: 'NO' })} />
      </>
    );
  } else if (phase === 'review') {
    main = <Btn kind="print" icon="🖨️" hi="प्रिंट करें" en="Print the form" lang={lang} onClick={() => dispatch({ type: 'PRINT' })} />;
  } else if (phase === 'choose_form') {
    main = state.forms.map((form) => (
      <Btn
        key={form.id}
        kind="primary"
        icon="📝"
        hi={form.choice.label_hi}
        en={form.choice.label_en}
        lang={lang}
        onClick={() => dispatch({ type: 'CHOOSE_FORM', formId: form.id })}
      />
    ));
  }

  return (
    <div className="actions">
      {main && <div className="actions__main">{main}</div>}
      <div className="actions__more">
        {micIdle && <Btn kind="mic" icon="🎤" hi="बोलकर बताइए" en="Speak" lang={lang} onClick={() => dispatch({ type: 'LISTEN' })} />}
        {phase === 'field' && (
          <>
            <Btn icon="🔁" hi="दोबारा सुनें" en="Repeat" lang={lang} onClick={command('repeat')} />
            <Btn icon="⬅" hi="पिछला सवाल" en="Back" lang={lang} onClick={command('back')} />
            <Btn icon="💡" hi="मदद" en="Help" lang={lang} onClick={command('help')} />
            {!field.required && step === 'ask' && <Btn icon="⏭" hi="छोड़ें" en="Skip" lang={lang} onClick={command('skip')} />}
          </>
        )}
        {phase !== 'field' && <Btn icon="🔁" hi="दोबारा सुनें" en="Repeat" lang={lang} onClick={command('repeat')} />}
        <Btn icon="⏸" hi="रुकें" en="Pause" lang={lang} onClick={command('pause')} />
      </div>
    </div>
  );
}
