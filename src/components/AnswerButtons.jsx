import { LANGUAGES, currentField } from '../engine/flow.js';
import { usesKeypad } from '../forms/index.js';
import { numberToWordsHI } from '../lib/numbers.js';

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

/** The options of a choice or period question, as { key, hi, en, answer } (answer is what a tap "says"). */
function optionsOf(field) {
  // A tap sends the option's id, so it always picks exactly that option (validators.js "option:<id>").
  if (field?.type === 'choice') {
    return field.choices.map((c) => ({ key: c.id, hi: c.label_hi, en: c.label_en, answer: `option:${c.id}` }));
  }
  if (field?.type === 'band') {
    return field.bands.map((b) => ({ key: b.id, hi: b.label_hi, en: b.label_en, answer: `option:${b.id}` }));
  }
  if (field?.type === 'yesno') {
    return [
      { key: 'yes', hi: 'हाँ', en: 'Yes', answer: 'हाँ', kind: 'yes', icon: '✔' },
      { key: 'no', hi: 'नहीं', en: 'No', answer: 'नहीं', kind: 'no', icon: '✘' },
    ];
  }
  if (field?.type === 'months') {
    return field.allowed.map((m) => {
      const years = m / 12;
      return Number.isInteger(years)
        ? { key: m, hi: `${numberToWordsHI(years)} साल`, en: `${years} ${years === 1 ? 'year' : 'years'}`, answer: `${m} months` }
        : { key: m, hi: `${numberToWordsHI(m)} महीने`, en: `${m} months`, answer: `${m} months` };
    });
  }
  return [];
}

function Btn({ onClick, kind = 'secondary', ...label }) {
  return (
    <button type="button" className={`btn btn--${kind}`} onClick={onClick}>
      <Label {...label} />
    </button>
  );
}

/**
 * Push-to-talk: hold to speak, let go to send. Pointer events (mouse, touch, pen) and Space / Enter on the
 * keyboard. The button stays while the mic is open, so letting go always lands on it.
 */
function HoldToTalk({ status, lang }) {
  const holding = status.mode === 'preparing' || status.mode === 'listening';
  const down = (event) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    status.press();
  };
  const up = () => status.release();
  const key = (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.type === 'keydown' && !event.repeat) status.press();
    if (event.type === 'keyup') status.release();
  };
  return (
    <button
      type="button"
      className={`btn btn--mic btn--hold${holding ? ' btn--holding' : ''}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
      onKeyUp={key}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Label icon="🎤" hi={holding ? 'बोलिए… छोड़ें तो भेज देंगे' : 'दबाकर रखें और बोलें'} en={holding ? 'Speak… let go to send' : 'Hold to talk'} lang={lang} />
    </button>
  );
}

export default function AnswerButtons({ state, status, dispatch, pushToTalk = false }) {
  const { phase, step, lang } = state;
  const command = (type) => () => dispatch({ type: 'COMMAND', command: { type } });
  const field = phase === 'field' ? currentField(state) : null;
  const micIdle = status.mode === 'idle' && phase !== 'idle' && !(usesKeypad(field) && step === 'ask');

  let main = null;
  if (state.leaving) {
    // "नया फ़ॉर्म" was tapped or said with answers on the form: say yes to clear them, no to carry on.
    return (
      <div className="actions">
        <div className="actions__main">
          <Btn kind="yes" icon="✔" hi="हाँ, नया शुरू करें" en="Yes, start again" lang={lang} onClick={() => dispatch({ type: 'YES' })} />
          <Btn kind="no" icon="✘" hi="नहीं, यही भरें" en="No, keep filling" lang={lang} onClick={() => dispatch({ type: 'NO' })} />
        </div>
      </div>
    );
  } else if (phase === 'language') {
    main = LANGUAGES.map((l) => (
      <Btn key={l.id} kind="primary" hi={l.label_hi} en={l.label_en} lang={l.id} onClick={() => dispatch({ type: 'SET_LANG', lang: l.id })} />
    ));
  } else if (phase === 'field' && step === 'confirm') {
    // The verification card: the buttons say what they do, with an icon so colour is never the only cue.
    main = (
      <>
        <Btn kind="yes" icon="✓" hi="हाँ, सही है" en="Yes, it's right" lang={lang} onClick={() => dispatch({ type: 'YES' })} />
        <Btn kind="no" icon="✗" hi="नहीं, बदलो" en="No, change it" lang={lang} onClick={() => dispatch({ type: 'NO' })} />
      </>
    );
  } else if (phase === 'consent') {
    main = (
      <>
        {/* Short labels: the button names the word to say. Any yes or no phrasing is understood anyway. */}
        <Btn kind="yes" icon="✔" hi="हाँ" en="Yes" lang={lang} onClick={() => dispatch({ type: 'YES' })} />
        <Btn kind="no" icon="✘" hi="नहीं" en="No" lang={lang} onClick={() => dispatch({ type: 'NO' })} />
      </>
    );
  } else if (phase === 'field' && step === 'ask' && optionsOf(field).length) {
    // A choice question gets one big button per option. A tap is an answer like any other: validated and
    // read back ("आपने चुना: महिला। सही है?").
    main = optionsOf(field).map((o) => (
      <Btn
        key={o.key}
        kind={o.kind || 'primary'}
        icon={o.icon}
        hi={o.hi}
        en={o.en}
        lang={lang}
        onClick={() => dispatch({ type: 'ANSWER', alternatives: [o.answer], via: 'button' })}
      />
    ));
  } else if (phase === 'review') {
    main = <Btn kind="print" icon="🖨️" hi="प्रिंट करें" en="Print the form" lang={lang} onClick={() => dispatch({ type: 'PRINT' })} />;
  } else if (phase === 'choose_form') {
    main = state.forms.map((form) => (
      <Btn
        key={form.id}
        kind="choice"
        icon={form.choice.icon || '📝'}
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
        {pushToTalk && (status.mode === 'hold' || status.mode === 'preparing' || status.mode === 'listening') && <HoldToTalk status={status} lang={lang} />}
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
        {phase !== 'idle' && phase !== 'printed' && (
          <Btn icon="🏠" hi="नया फ़ॉर्म" en="Start again" lang={lang} onClick={command('restart')} />
        )}
      </div>
    </div>
  );
}
