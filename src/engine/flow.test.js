import { describe, it, expect } from 'vitest';
import { initialState, reduce, P, join, nextTimeout, openingQuestion, WARN_AFTER_MS, RESET_AFTER_MS, AFTER_PRINT_MS, PAUSED_RESET_MS } from './flow.js';
import { mapRecognitionError } from '../lib/speech.js';
import { FORMS, getForm } from '../forms/index.js';
import { printRows, assertPrintable } from '../print/layout.js';

const NOW = new Date(2026, 10, 29, 10, 0).getTime();

/** Run actions from the start screen. Strings are answers (as if heard), objects are actions. */
function play(...steps) {
  let state = initialState({ forms: FORMS });
  for (const step of steps) {
    const action = typeof step === 'string' ? { type: 'ANSWER', alternatives: [step], via: 'voice' } : step;
    state = reduce(state, action);
  }
  return state;
}

const START = { type: 'START', now: NOW };

describe('opening: IDLE → LANGUAGE → CONSENT → CHOOSE_FORM', () => {
  it('starts idle and silent', () => {
    const state = initialState({ forms: FORMS });
    expect(state.phase).toBe('idle');
    expect(state.turn).toBeNull();
  });

  it('asks for the language after the tap, and listens in hi-IN', () => {
    const state = play(START);
    expect(state.phase).toBe('language');
    expect(state.startedAt).toBe(NOW);
    expect(state.turn).toMatchObject({ id: 1, say: P.language, listen: true, recogLang: 'hi-IN', print: false });
  });

  it.each([
    ['हिंदी', 'hi'],
    ['हिन्दी में', 'hi'],
    ['English', 'en'],
    ['इंग्लिश', 'en'],
    ['अंग्रेज़ी में बात करेंगे', 'en'],
  ])('language "%s" -> %s, then consent in that language', (said, lang) => {
    const state = play(START, said);
    expect(state.phase).toBe('consent');
    expect(state.lang).toBe(lang);
    expect(state.turn.say).toEqual(P.consent);
    expect(state.turn.recogLang).toBe(lang === 'en' ? 'en-IN' : 'hi-IN');
  });

  it('asks the language again when the answer is unclear', () => {
    const state = play(START, 'पता नहीं');
    expect(state.phase).toBe('language');
    expect(state.turn.say).toEqual(join(P.unclear, P.language));
    expect(state.turn.id).toBe(2);
  });

  it('accepts the language from a big button', () => {
    expect(play(START, { type: 'SET_LANG', lang: 'en' })).toMatchObject({ phase: 'consent', lang: 'en' });
  });

  it('moves on to the form choice when consent is given', () => {
    for (const yes of ['हाँ', 'जी हाँ', 'ठीक है', 'yes', 'आगे बढ़े और हाँ', 'ok चलो', { type: 'YES' }]) {
      const state = play(START, 'हिंदी', yes);
      expect(state.phase).toBe('choose_form');
      expect(state.turn.say.hi).toBe('कौनसा फ़ॉर्म भरना है? बोलिए, री-केवाईसी, निकासी, या एफ़डी।'); // short option names
    }
  });

  it('asks again, pointing at the buttons, for a yes that contradicts itself', () => {
    const state = play(START, 'हिंदी', 'हाँ नहीं');
    expect(state.phase).toBe('consent');
    expect(state.turn.say.hi).toBe(
      'माफ़ कीजिए, समझ नहीं आया। आप नीचे बटन भी दबा सकते हैं। आपकी जानकारी सिर्फ़ फ़ॉर्म भरने के लिए है, कुछ भी सेव नहीं होगा। आगे बढ़ें? हाँ या नहीं बोलिए।',
    );
    expect(play(START, 'हिंदी', 'मत बढ़ो').phase).toBe('idle'); // a no: goodbye
  });

  it('says goodbye and keeps nothing when consent is refused', () => {
    for (const no of ['नहीं', 'जी नहीं', { type: 'NO' }]) {
      const state = play(START, 'हिंदी', no);
      expect(state.phase).toBe('idle');
      expect(state.turn).toMatchObject({ say: P.bye, listen: false });
      expect(state.values).toEqual({});
    }
  });

  it('asks for a clear yes or no on consent', () => {
    const state = play(START, 'हिंदी', 'शायद');
    expect(state.phase).toBe('consent');
    expect(state.turn.say).toEqual(join(P.unclear, P.consent));
  });

  it('repeats the question on "दोबारा" without counting it as an answer', () => {
    const state = play(START, 'हिंदी', 'दोबारा');
    expect(state.phase).toBe('consent');
    expect(state.turn.say).toEqual(P.consent);
  });

  it.each(['पैसे निकालने की पर्ची', 'निकासी पर्ची', 'निकासी', 'withdrawal', 'cash', 'दूसरा वाला', 'पैसे निकालने हैं'])('form "%s" opens the withdrawal slip at the name', (said) => {
    const state = play(START, 'हिंदी', 'हाँ', said);
    expect(state).toMatchObject({ phase: 'field', formId: 'withdrawal', fieldId: 'name', step: 'ask' });
    expect(state.turn.say.hi).toBe('खाताधारक का पूरा नाम बताइए।');
    expect(state.turn.listen).toBe(true);
  });

  it.each(['केवाईसी पर्ची', 'के वाई सी पर्ची', 'KYC parchi', 'के वाईसी पर्ची', 'केवाई सी पर्ची', 'के.वाई.सी.'])('form "%s" opens Re-KYC, not withdrawal', (said) => {
    const state = play(START, 'हिंदी', 'हाँ', said);
    expect(state).toMatchObject({ phase: 'field', formId: 'rekyc', fieldId: 'customer_id', step: 'ask' });
  });

  it('form "एफडी पर्ची" opens FD', () => {
    const state = play(START, 'हिंदी', 'हाँ', 'एफडी पर्ची');
    expect(state).toMatchObject({ phase: 'field', formId: 'fd', fieldId: 'name', step: 'ask' });
  });

  it.each(['पर्ची भरनी है', 'फॉर्म भरना है', 'पर्ची', 'parchi', 'slip', 'form'])('generic phrase "%s" re-asks instead of opening withdrawal', (said) => {
    const state = play(START, 'हिंदी', 'हाँ', said);
    expect(state).toMatchObject({ phase: 'choose_form', formId: null });
    expect(state.turn.say.hi).toBe('कौन सी पर्ची भरनी है? बोलिए, री-केवाईसी, निकासी, या एफ़डी।');
    expect(state.turn.listen).toBe(true);
  });

  it('opens a form from its big button', () => {
    const state = play(START, 'हिंदी', 'हाँ', { type: 'CHOOSE_FORM', formId: 'withdrawal' });
    expect(state).toMatchObject({ phase: 'field', fieldId: 'name' });
  });

  it('uses the first alternative that matches (decision B)', () => {
    const state = play(START, { type: 'ANSWER', alternatives: ['इंदी', 'हिंदी'] });
    expect(state).toMatchObject({ phase: 'consent', lang: 'hi' });
  });

  it('never listens when the browser has no recognition, and opens the typed box', () => {
    const state = reduce(initialState({ forms: FORMS }), { ...START, canListen: false });
    expect(state).toMatchObject({ micOff: true, typedOpen: true });
    expect(state.turn.listen).toBe(false);
  });

  it('gives every turn a new id, also across a restart', () => {
    const declined = play(START, 'हिंदी', 'नहीं');
    const restarted = reduce(declined, START);
    expect(restarted.turn.id).toBeGreaterThan(declined.turn.id);
  });
});

const atName = [START, 'हिंदी', 'हाँ', 'निकासी'];
const keypad = (digits) => ({ type: 'ANSWER', alternatives: [digits], via: 'keypad' });
const typed = (text) => ({ type: 'ANSWER', alternatives: [text], via: 'typed' });
const silence = { type: 'RECOG_ERROR', error: { code: 'no-speech', retry: true, message: { hi: 'आवाज़ नहीं आई, कृपया बोलिए।', en: 'No sound.' } } };
const blocked = { type: 'RECOG_ERROR', error: { code: 'not-allowed', retry: false, message: { hi: 'माइक की अनुमति नहीं है।', en: 'Mic blocked.' } } };

describe('field loop: ASK → LISTEN → CONFIRM', () => {
  it('reads a name back from what was heard, and shows it in capitals', () => {
    const state = play(...atName, 'मेरा नाम रमेश कुमार है');
    expect(state).toMatchObject({ phase: 'field', fieldId: 'name', step: 'confirm' });
    expect(state.pending).toMatchObject({ value: 'RAMESH KUMAR', display: 'RAMESH KUMAR', via: 'voice' });
    expect(state.turn.say.hi).toBe('आपने कहा: रमेश कुमार। सही है? हाँ या नहीं बोलिए।');
    expect(state.turn.listen).toBe(true);
  });

  it('at a read-back only clear yes/no words count: hedges, a bare जी, अच्छा, हम्म, पता नहीं ask again', () => {
    for (const vague of ['जी', 'जी जी', 'शायद सही है', 'लगता है सही है', 'अच्छा', 'हम्म', 'पता नहीं', 'पता नहीं बेटा', 'क्या बोले सुनाई नहीं दिया']) {
      const state = play(...atName, 'रमेश कुमार', vague);
      expect(state, vague).toMatchObject({ fieldId: 'name', step: 'confirm', pending: { value: 'RAMESH KUMAR' } });
      expect(state.values.name, vague).toBeUndefined();
    }
    for (const clear of ['जी हाँ', 'हाँ जी', 'जी सही है', 'ठीक है', 'हाँ']) expect(play(...atName, 'रमेश कुमार', clear).values.name.value, clear).toBe('RAMESH KUMAR');
    expect(play(...atName, 'रमेश कुमार', 'जी नहीं')).toMatchObject({ fieldId: 'name', step: 'ask' });
    expect(play(...atName, 'रमेश कुमार', 'राकेश कुमार').pending.value).toBe('RAKESH KUMAR'); // the corrected value straight away
  });

  it('a sensitive number said out loud: scrubbed from the screen and the value, and the person is asked not to say it', () => {
    const state = play(...atName, 'रमेश कुमार है जी और मेरा खाता नंबर है 10293847561');
    expect(state.heard).toBe('रमेश कुमार है जी और मेरा खाता नंबर है •••');
    expect(state.turn.say.hi.startsWith('कृपया यह नंबर बोलकर न बताएं।')).toBe(true);
    expect(JSON.stringify(state)).not.toMatch(/10293847561/);
    const readBack = play(...atName, 'रमेश कुमार', 'हाँ सही है और मेरा पैन नंबर CKPPM4412K है');
    expect(readBack.values.name.value).toBe('RAMESH KUMAR');
    expect(readBack.turn.say.hi.startsWith('कृपया यह नंबर बोलकर न बताएं।')).toBe(true);
    expect(JSON.stringify(readBack)).not.toMatch(/4412/);
  });

  it('saves on yes and asks for the account number on the keypad, without listening', () => {
    const state = play(...atName, 'रमेश कुमार', 'हाँ');
    expect(state.values.name.value).toBe('RAMESH KUMAR');
    expect(state).toMatchObject({ fieldId: 'account', step: 'ask', attempts: 0 });
    expect(state.turn.say.hi).toBe('ठीक है। खाता संख्या नीचे के बटनों से दबाइए।');
    expect(state.turn.listen).toBe(false);
  });

  it('never reads the account number aloud', () => {
    const state = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'));
    expect(state.pending).toMatchObject({ value: '123456789012', display: '1234 5678 9012', speech: null });
    expect(state.turn.say.hi).toBe('स्क्रीन पर लिखा नंबर देखिए। सही है? हाँ या नहीं बोलिए।');
    expect(state.turn.say.hi).not.toMatch(/\d/);
  });

  it('reads an amount back in words and a mobile number digit by digit', () => {
    const amount = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'डेढ़ लाख');
    expect(amount.pending.value).toBe(150000);
    expect(amount.turn.say.hi).toBe('आपने कहा: एक लाख पचास हज़ार रुपये। सही है?'); // the third read-back: no hint
    const mobile = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', '98765 43210');
    expect(mobile.turn.say.hi).toBe('आपने कहा: नौ आठ सात छह पाँच। चार तीन दो एक शून्य। सही है?');
  });

  it('reads back a tapped option as "आपने चुना", through the same validation', () => {
    const toGender = [START, 'हिंदी', 'हाँ', 'एफडी', 'सीता देवी', 'हाँ', '15 मार्च 1958', 'हाँ'];
    const asked = play(...toGender);
    expect(asked.fieldId).toBe('gender');
    const tapped = play(...toGender, { type: 'ANSWER', alternatives: ['Female'], via: 'button' });
    expect(tapped).toMatchObject({ step: 'confirm', pending: { value: 'female', display: 'FEMALE', via: 'button' } });
    expect(tapped.turn.say.hi).toBe('आपने चुना: महिला। सही है?');
    expect(tapped.turn.say.en).toBe('You chose: Female. Is that right?');
  });

  it('says "हाँ या नहीं बोलिए" on the first two read-backs of a session, and again on any re-ask', () => {
    const HINT = 'हाँ या नहीं बोलिए।';
    const toAmount = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ'];
    expect(play(...atName, 'रमेश कुमार').turn.say.hi).toMatch(new RegExp(`सही है\\? ${HINT}$`)); // 1st
    expect(play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012')).turn.say.hi).toMatch(new RegExp(`${HINT}$`)); // 2nd
    const third = play(...toAmount, 'पाँच हज़ार');
    expect(third.turn.say.hi).toBe('आपने कहा: पाँच हज़ार रुपये। सही है?');
    expect(third.readBacks).toBe(3);

    // An unclear answer or "दोबारा" asks the read-back again, with the hint (a silence just listens again).
    expect(play(...toAmount, 'पाँच हज़ार', 'क्या पता').turn.say.hi).toMatch(new RegExp(`सही है\\? ${HINT}$`));
    expect(play(...toAmount, 'पाँच हज़ार', 'दोबारा').turn.say.hi).toBe(`आपने कहा: पाँच हज़ार रुपये। सही है? ${HINT}`);
    expect(play(...toAmount, 'पाँच हज़ार', silence).turn).toMatchObject({ say: null, listen: true });
    // After a "no" the field is asked again, and its next read-back has the hint.
    expect(play(...toAmount, 'पाँच हज़ार', 'नहीं', 'छह हज़ार').turn.say.hi).toBe(`आपने कहा: छह हज़ार रुपये। सही है? ${HINT}`);
    // The next field starts afresh: no hint.
    expect(play(...toAmount, 'पाँच हज़ार', 'नहीं', 'छह हज़ार', 'हाँ', '9876543210').turn.say.hi).not.toContain(HINT);

    // A new session counts from zero again.
    const again = play(...toAmount, 'पाँच हज़ार', 'हाँ', '9876543210', 'हाँ', { type: 'NEW_FORM' }, ...atName, 'सीता देवी');
    expect(again.turn.say.hi).toBe(`आपने कहा: सीता देवी। सही है? ${HINT}`);
  });

  it('fills the whole slip and reaches review', () => {
    const state = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', '9876543210', 'हाँ');
    expect(state.phase).toBe('review');
    expect(Object.keys(state.values)).toEqual(['name', 'account', 'amount', 'mobile']);
    expect(state.values.amount.value).toBe(5000);
    expect(state.turn.say.hi).toMatch(/^ठीक है। फ़ॉर्म भर गया।/);
  });

  it('says "आपने लिखा" for a typed answer', () => {
    const state = play(...atName, typed('Ramesh Kumar'));
    expect(state.pending).toMatchObject({ value: 'RAMESH KUMAR', via: 'typed' });
    expect(state.turn.say.hi).toBe('आपने लिखा: Ramesh Kumar। सही है? हाँ या नहीं बोलिए।');
  });

  it('confirms with the big buttons too', () => {
    const yes = play(...atName, 'रमेश कुमार', { type: 'YES' });
    expect(yes.fieldId).toBe('account');
    const no = play(...atName, 'रमेश कुमार', { type: 'NO' });
    expect(no).toMatchObject({ fieldId: 'name', step: 'ask', attempts: 1, pending: null });
  });

  it('keeps the reason for asking again as a notice for the screen, and clears it on the next question', () => {
    const toMobile = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ'];
    expect(play(...toMobile, '98765').notice.hi).toBe('मोबाइल नंबर में दस अंक होने चाहिए, आपने पाँच बोले।');
    expect(play(...toMobile, '98765', '9876543210').notice).toBeNull();
    expect(play(...atName, silence).notice.hi).toBe('आवाज़ नहीं आई, कृपया बोलिए।');
  });

  it('asks again on "no" to a misheard answer', () => {
    const state = play(...atName, 'रमेश कुमार', 'नहीं');
    expect(state).toMatchObject({ fieldId: 'name', step: 'ask', attempts: 1 });
    expect(state.turn.say.hi).toBe('ठीक है, फिर से बताइए। खाताधारक का पूरा नाम बताइए।');
    expect(state.values).toEqual({});
  });

  it('takes a corrected value said instead of yes or no', () => {
    const state = play(...atName, 'रमेश कुमार', 'रमेश कुमार शर्मा');
    expect(state).toMatchObject({ step: 'confirm', pending: { value: 'RAMESH KUMAR SHARMA' } });
  });

  it('explains an invalid answer and asks again', () => {
    const toMobile = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ'];
    const state = play(...toMobile, '98765 4321');
    expect(state).toMatchObject({ fieldId: 'mobile', step: 'ask', attempts: 1 });
    expect(state.turn.say.hi).toBe('मोबाइल नंबर में दस अंक होने चाहिए, आपने नौ बोले। आपका मोबाइल नंबर क्या है? न देना हो तो बोलिए, छोड़ो।');
  });

  it('uses the first alternative that validates (decision B)', () => {
    const state = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', {
      type: 'ANSWER',
      alternatives: ['पाँच हज़ार की', 'पाँच हज़ार'],
    });
    expect(state.pending).toMatchObject({ value: 5000, text: 'पाँच हज़ार की' });
  });

  it('asks to speak slowly on the second failure and hands over to staff on the third', () => {
    const second = play(...atName, 'मेरा नाम', 'मेरा नाम');
    expect(second.attempts).toBe(2);
    expect(second.turn.say.hi).toBe('कृपया पूरा नाम बोलिए। कृपया धीरे-धीरे बोलिए। खाताधारक का पूरा नाम बताइए।');
    const third = play(...atName, 'मेरा नाम', 'रमेश', 'नहीं', 'मेरा नाम');
    expect(third).toMatchObject({ attempts: 3, typedOpen: true });
    expect(third.turn.say.hi).toBe('कृपया पूरा नाम बोलिए। कृपया स्टाफ़ की मदद लें, या नीचे लिखकर भरें।');
    expect(third.turn.listen).toBe(false);
  });

  it('asks for yes or no when the confirm answer is neither', () => {
    const toAmount = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार'];
    const state = play(...toAmount, 'क्या पता');
    expect(state).toMatchObject({ step: 'confirm', attempts: 0 });
    expect(state.turn.say.hi).toBe('माफ़ कीजिए, समझ नहीं आया। आप नीचे बटन भी दबा सकते हैं। आपने कहा: पाँच हज़ार रुपये। सही है? हाँ या नहीं बोलिए।');
  });

  it('never takes a contradictory "हाँ नहीं" as the corrected name (found driving the app on :8080)', () => {
    const confirming = play(...atName, 'रमेश कुमार शर्मा');
    const state = play(...atName, 'रमेश कुमार शर्मा', 'हाँ नहीं');
    expect(state).toMatchObject({ step: 'confirm', pending: confirming.pending, attempts: 0 });
    expect(state.turn.say.hi).toBe('माफ़ कीजिए, समझ नहीं आया। आप नीचे बटन भी दबा सकते हैं। आपने कहा: रमेश कुमार शर्मा। सही है? हाँ या नहीं बोलिए।');
    expect(play(...atName, 'रमेश कुमार शर्मा', 'हाँ नहीं', 'हां जी').values.name.value).toBe('RAMESH KUMAR SHARMA');
    // A later alternative doesn't overrule the contradiction in the first one.
    const twoAlternatives = { type: 'ANSWER', alternatives: ['हाँ नहीं', 'हाँ'], via: 'voice' };
    expect(play(...atName, 'रमेश कुमार शर्मा', twoAlternatives)).toMatchObject({ step: 'confirm', notice: P.unclear, values: {} });
  });

  it('still takes a corrected value said without "नहीं" in the read-back', () => {
    const state = play(...atName, 'रमेश कुमार', 'रमेश कुमार शर्मा');
    expect(state).toMatchObject({ step: 'confirm', pending: { value: 'RAMESH KUMAR SHARMA' } });
  });
});

describe('silence and recognition errors', () => {
  it('a silence is ignored without a word: the mic opens again, the notice is on screen only', () => {
    const state = play(...atName, silence);
    expect(state).toMatchObject({ silences: 1, typedOpen: false, notice: { hi: 'आवाज़ नहीं आई, कृपया बोलिए।' } });
    expect(state.turn).toMatchObject({ say: null, listen: true });
    expect(state.prompt.hi).toBe('खाताधारक का पूरा नाम बताइए।'); // the question stays on screen
  });

  it('after two silences in a row the mic stays off, silently, with the typed box open', () => {
    const state = play(...atName, silence, silence);
    expect(state).toMatchObject({ silences: 2, typedOpen: true });
    expect(state.turn).toMatchObject({ say: null, listen: false });
  });

  it('resets the silence count when something is heard', () => {
    expect(play(...atName, silence, 'रमेश कुमार', silence).silences).toBe(1);
  });

  it('turns the mic off when it is blocked, but keeps talking and takes typed answers', () => {
    const state = play(...atName, blocked);
    expect(state).toMatchObject({ micOff: true, typedOpen: true, notice: null, micError: { code: 'not-allowed' } });
    expect(state.turn).toMatchObject({ say: { hi: 'माइक की अनुमति नहीं है। कृपया बटन दबाइए, या नीचे लिखिए।' }, listen: false });
    expect(state.prompt.hi).toBe('खाताधारक का पूरा नाम बताइए।'); // the question stays on screen
    const next = play(...atName, blocked, typed('Ramesh Kumar'), { type: 'YES' }, keypad('123456789012'), { type: 'YES' });
    expect(next.fieldId).toBe('amount');
    expect(next.turn.listen).toBe(false);
  });

  it('tries the mic again from the mic button, without repeating the question', () => {
    const state = play(...atName, blocked, { type: 'LISTEN' });
    expect(state).toMatchObject({ micOff: false, micError: null, silences: 0 });
    expect(state.turn).toMatchObject({ say: null, listen: true });
    expect(state.prompt.hi).toBe('खाताधारक का पूरा नाम बताइए।');
  });

  it('shows why an opening question is asked again, and clears it on the next step', () => {
    expect(play(START, 'पता नहीं')).toMatchObject({ phase: 'language', notice: P.unclear });
    expect(play(START, 'पता नहीं', 'हिंदी')).toMatchObject({ phase: 'consent', notice: null });
    expect(play(START, 'हिंदी', 'हम्म', 'हाँ')).toMatchObject({ phase: 'choose_form', notice: null });
  });

  it('keeps the steps to fix a mic problem, and the opening question, on screen', () => {
    const error = mapRecognitionError('not-allowed');
    const state = play(START, { type: 'RECOG_ERROR', error });
    expect(state).toMatchObject({ phase: 'language', micOff: true, micError: { code: 'not-allowed', kind: 'permission' } });
    expect(state.micError.fix.hi).toMatch(/Allow/);
    expect(state.prompt).toEqual(P.language);
    expect(openingQuestion(state)).toEqual(P.language);
    for (const code of ['network', 'audio-capture', 'service-not-allowed', 'language-not-supported']) {
      expect(play(START, { type: 'RECOG_ERROR', error: mapRecognitionError(code) }).micError.fix, code).not.toBeNull();
    }
  });

  it('closes the mic when the typed box is opened', () => {
    const state = play(...atName, { type: 'OPEN_TYPED' });
    expect(state).toMatchObject({ typedOpen: true });
    expect(state.turn).toMatchObject({ say: null, listen: false });
  });
});

describe('global commands', () => {
  const atAmount = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ'];
  const atMobile = [...atAmount, 'पाँच हज़ार', 'हाँ'];
  const command = (type, extra = {}) => ({ type: 'COMMAND', command: { type, ...extra } });

  it('repeats the question on "दोबारा" or "क्या", and the read-back in the confirm step', () => {
    expect(play(...atAmount, 'दोबारा').turn.say.hi).toBe('कितने रुपये निकालने हैं?');
    expect(play(...atAmount, 'क्या बोला').turn.say.hi).toBe('कितने रुपये निकालने हैं?');
    expect(play(...atAmount, 'पाँच हज़ार', 'फिर से बोलिए').turn.say.hi).toBe('आपने कहा: पाँच हज़ार रुपये। सही है? हाँ या नहीं बोलिए।');
  });

  it('does not treat an answer that starts with a command word as a command', () => {
    expect(play(...atAmount, 'दोबारा पाँच हज़ार').pending.value).toBe(5000);
  });

  it('explains the field with an example on "समझ नहीं आया"', () => {
    const state = play(...atAmount, 'समझ नहीं आया');
    expect(state.turn.say.hi).toBe('रकम बोलिए, जैसे पाँच हज़ार, या डेढ़ लाख। कितने रुपये निकालने हैं?');
    expect(state.attempts).toBe(0);
  });

  it('"मदद" hands over to the staff: the field\'s help, the staff sentence, mic off, typed box open', () => {
    const state = play(...atAmount, 'मदद');
    expect(state).toMatchObject({ fieldId: 'amount', typedOpen: true, attempts: 0, values: play(...atAmount).values });
    expect(state.turn).toMatchObject({ listen: false });
    expect(state.turn.say.hi).toBe('रकम बोलिए, जैसे पाँच हज़ार, या डेढ़ लाख। कृपया स्टाफ़ की मदद लें, या नीचे लिखकर भरें।');
    expect(play(...atAmount, { type: 'COMMAND', command: { type: 'help' } })).toMatchObject({ typedOpen: true });
    expect(play(...atAmount, 'पाँच हज़ार', 'मदद चाहिए')).toMatchObject({ typedOpen: true, step: 'confirm' }); // at the read-back too
    expect(play(START, 'हिंदी', 'मदद').turn.say.hi).toBe('कृपया स्टाफ़ की मदद लें, या नीचे लिखकर भरें।'); // and in the opening
  });

  it('"दोहराओ", "फिर से बोलो" repeat the question; "पीछे" goes back', () => {
    for (const said of ['दोहराओ', 'दोहराइए जी', 'फिर से बोलो', 'एक बार फिर बोलिए']) {
      expect(play(...atAmount, said), said).toMatchObject({ fieldId: 'amount', step: 'ask', attempts: 0, notice: null });
      expect(play(...atAmount, said).turn.say.hi, said).toBe('कितने रुपये निकालने हैं?');
    }
    expect(play(...atAmount, 'पीछे')).toMatchObject({ fieldId: 'account' });
    expect(play(...atAmount, 'पीछे जाओ')).toMatchObject({ fieldId: 'account' });
  });

  it('goes back to the previous field and keeps its value until it is confirmed again', () => {
    const state = play(...atAmount, 'वापस');
    expect(state).toMatchObject({ fieldId: 'account', step: 'ask' });
    expect(state.values.account.value).toBe('123456789012');
    const after = play(...atAmount, 'वापस', keypad('999988887777'), 'हाँ');
    expect(after.values.account.value).toBe('999988887777');
    expect(after.fieldId).toBe('amount');
  });

  it('stays on the first question on "back"', () => {
    const state = play(...atName, 'पीछे');
    expect(state.fieldId).toBe('name');
    expect(state.turn.say.hi).toBe('यह पहला सवाल है। खाताधारक का पूरा नाम बताइए।');
  });

  it('skips an optional field but not a required one', () => {
    const skipped = play(...atMobile, 'छोड़ो');
    expect(skipped.phase).toBe('review');
    expect(skipped.values.mobile).toMatchObject({ value: null, via: 'skip' });
    expect(skipped.turn.say.hi).toMatch(/^ठीक है, छोड़ दिया। फ़ॉर्म भर गया।/);
    const required = play(...atAmount, 'skip');
    expect(required.fieldId).toBe('amount');
    expect(required.turn.say.hi).toBe('यह भरना ज़रूरी है। कितने रुपये निकालने हैं?');
  });

  it('skips an optional field on "नहीं है"', () => {
    expect(play(...atMobile, 'मोबाइल नहीं है').values.mobile.value).toBeNull();
    expect(play(...atAmount, 'नहीं').fieldId).toBe('amount'); // required: no skip
  });

  it('jumps to a field on "<field> बदलो", then carries on where it left off', () => {
    const jumped = play(...atMobile, 'नाम बदलो');
    expect(jumped).toMatchObject({ fieldId: 'name', step: 'ask' });
    const back = play(...atMobile, 'नाम बदलो', 'रमेश कुमार शर्मा', 'हाँ');
    expect(back.values.name.value).toBe('RAMESH KUMAR SHARMA');
    expect(back.fieldId).toBe('mobile');
  });

  it('asks again when the field to change is unclear', () => {
    const state = play(...atAmount, 'बदलो');
    expect(state.fieldId).toBe('amount');
    expect(state.turn.say.hi).toBe('माफ़ कीजिए, समझ नहीं आया। कितने रुपये निकालने हैं?');
  });

  it('pauses on "रुको" and ignores everything until resumed', () => {
    const paused = play(...atAmount, 'रुको');
    expect(paused).toMatchObject({ paused: true, fieldId: 'amount' });
    expect(paused.turn).toMatchObject({ say: P.paused, listen: false });
    expect(play(...atAmount, 'रुको', 'पाँच हज़ार', { type: 'YES' })).toMatchObject({ paused: true, pending: null });
    const resumed = play(...atAmount, 'रुको', { type: 'RESUME' });
    expect(resumed).toMatchObject({ paused: false, fieldId: 'amount' });
    expect(resumed.turn).toMatchObject({ say: { hi: 'कितने रुपये निकालने हैं?' }, listen: true });
  });

  it('pauses in the opening questions too', () => {
    expect(play(START, 'रुकिए').paused).toBe(true);
  });

  it('runs the same commands from the big buttons', () => {
    expect(play(...atAmount, command('back')).fieldId).toBe('account');
    expect(play(...atMobile, command('skip')).phase).toBe('review');
    expect(play(...atAmount, command('help')).turn.say.hi).toMatch(/^रकम बोलिए/);
    expect(play(...atAmount, command('pause')).paused).toBe(true);
  });

  it('opens a field when it is tapped on the form preview', () => {
    expect(play(...atMobile, { type: 'EDIT', fieldId: 'amount' })).toMatchObject({ fieldId: 'amount', step: 'ask' });
  });
});

describe('review', () => {
  const filled = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', '9876543210', 'हाँ'];

  it('reads a short summary (fields marked "summary"), never the account number, and listens', () => {
    const state = play(...filled);
    expect(state.phase).toBe('review');
    expect(state.turn.say.hi).toBe(
      'ठीक है। फ़ॉर्म भर गया। खाताधारक का नाम: रमेश कुमार। रकम: पाँच हज़ार रुपये। ' +
        'सब सही है तो बोलिए, प्रिंट करो। कुछ बदलना हो तो उसका नाम बोलिए, जैसे नाम बदलो।',
    );
    expect(state.turn.say.hi).not.toMatch(/\d/);
    expect(state.turn.listen).toBe(true);
  });

  it('goes to a field on "<field> बदलो", or on just its name, and comes back to review', () => {
    expect(play(...filled, 'मोबाइल नंबर बदलो')).toMatchObject({ phase: 'field', fieldId: 'mobile' });
    expect(play(...filled, 'रकम')).toMatchObject({ phase: 'field', fieldId: 'amount' });
    const back = play(...filled, 'रकम बदलो', 'दस हज़ार', 'हाँ');
    expect(back.phase).toBe('review');
    expect(back.values.amount.value).toBe(10000);
    expect(back.turn.say.hi).toContain('रकम: दस हज़ार रुपये।');
  });

  it('opens a tapped field', () => {
    expect(play(...filled, { type: 'EDIT', fieldId: 'name' })).toMatchObject({ phase: 'field', fieldId: 'name' });
  });

  it('asks what to change on "no" or an unclear change', () => {
    expect(play(...filled, 'नहीं').turn.say.hi).toMatch(/^क्या बदलना है\?/);
    expect(play(...filled, 'बदलना है').turn.say.hi).toMatch(/^क्या बदलना है\?/);
    expect(play(...filled, 'नहीं').phase).toBe('review');
  });

  it('goes back to the last question on "वापस", explains on "समझ नहीं आया", hands over on "मदद"', () => {
    expect(play(...filled, 'वापस')).toMatchObject({ phase: 'field', fieldId: 'mobile' });
    expect(play(...filled, 'समझ नहीं आया').turn.say.hi).toMatch(/^कुछ बदलना हो तो/);
    expect(play(...filled, 'मदद')).toMatchObject({ phase: 'review', typedOpen: true });
    expect(play(...filled, { type: 'COMMAND', command: { type: 'repeat' } }).turn.say.hi).toBe(
      'सब सही है तो बोलिए, प्रिंट करो।',
    );
  });
});

describe('print', () => {
  const filled = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', 'छोड़ो'];

  it.each(['प्रिंट करो', 'print', 'हाँ सब सही है', 'छाप दो'])('"%s" on review prints, then says the form is ready', (said) => {
    const state = play(...filled, said);
    expect(state.phase).toBe('printed');
    expect(state.turn).toMatchObject({ print: true, listen: true, say: join(P.printed, P.afterPrint) });
    expect(state.values.name.value).toBe('RAMESH KUMAR');
  });

  it('prints from the print button, and only on review or after printing', () => {
    expect(play(...filled, { type: 'PRINT' }).phase).toBe('printed');
    expect(play(...atName, { type: 'PRINT' }).phase).toBe('field');
  });

  it('does not print on "नहीं, प्रिंट मत करो"', () => {
    expect(play(...filled, 'नहीं प्रिंट मत करो').phase).toBe('review');
  });
});

describe('after printing and inactivity (decision D)', () => {
  const printed = [...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', 'छोड़ो', 'प्रिंट करो'];

  it('prints again on "प्रिंट" or the button', () => {
    expect(play(...printed, 'दोबारा प्रिंट करो').turn.print).toBe(true);
    expect(play(...printed, { type: 'PRINT' }).turn).toMatchObject({ print: true, id: play(...printed).turn.id + 1 });
  });

  it('clears everything for the next person on "नया फ़ॉर्म" or the button', () => {
    for (const next of ['नया फ़ॉर्म', 'new form', { type: 'NEW_FORM' }]) {
      const state = play(...printed, next);
      expect(state).toMatchObject({ phase: 'idle', values: {}, formId: null, pending: null, heard: null });
      expect(state.turn).toMatchObject({ say: P.thanks, listen: false });
    }
  });

  it('stays quiet when nobody answers after printing', () => {
    const state = play(...printed, silence);
    expect(state.phase).toBe('printed');
    expect(state.turn).toMatchObject({ say: null, listen: false });
  });

  it('clears everything 60 s after printing', () => {
    expect(nextTimeout(play(...printed))).toEqual({ ms: AFTER_PRINT_MS, action: { type: 'TIMEOUT' } });
    const cleared = play(...printed, { type: 'TIMEOUT' });
    expect(cleared).toMatchObject({ phase: 'idle', values: {}, turn: null });
  });

  it('warns after 90 s without activity and clears 30 s later', () => {
    const filling = play(...atName, 'रमेश कुमार');
    expect(nextTimeout(filling)).toEqual({ ms: WARN_AFTER_MS, action: { type: 'INACTIVE' } });
    const warned = reduce(filling, { type: 'INACTIVE' });
    expect(warned).toMatchObject({ warned: true, pending: { value: 'RAMESH KUMAR' } });
    expect(warned.turn).toMatchObject({ say: P.stillThere, listen: false });
    expect(nextTimeout(warned)).toEqual({ ms: RESET_AFTER_MS - WARN_AFTER_MS, action: { type: 'TIMEOUT' } });
    expect(reduce(warned, { type: 'TIMEOUT' })).toMatchObject({ phase: 'idle', values: {}, pending: null });
  });

  it('carries on where it was when the person is still there', () => {
    const warned = play(...atName, 'रमेश कुमार', { type: 'INACTIVE' });
    const back = reduce(warned, { type: 'STILL_HERE' });
    expect(back).toMatchObject({ warned: false, step: 'confirm' });
    expect(back.turn.say.hi).toBe('आपने कहा: रमेश कुमार। सही है? हाँ या नहीं बोलिए।');
    expect(reduce(warned, { type: 'YES' })).toMatchObject({ warned: false, fieldId: 'account' });
  });

  it('never warns while paused: it waits quietly and only clears a forgotten form after 10 minutes', () => {
    const paused = play(...atName, 'रुको');
    expect(nextTimeout(paused)).toEqual({ ms: PAUSED_RESET_MS, action: { type: 'TIMEOUT' } });
    expect(reduce(paused, { type: 'INACTIVE' })).toBe(paused);
    expect(reduce(paused, { type: 'TIMEOUT' })).toMatchObject({ phase: 'idle', values: {} });
    expect(reduce(paused, { type: 'RESUME' })).toMatchObject({ paused: false, fieldId: 'name' });
  });

  it('has no timer on the start screen', () => {
    expect(nextTimeout(initialState({ forms: FORMS }))).toBeNull();
  });
});

describe('start again ("नया फ़ॉर्म") in the middle of a form', () => {
  const restart = { type: 'COMMAND', command: { type: 'restart' } };
  const filled = [...atName, 'रमेश कुमार', 'हाँ'];

  it('goes straight back to the start screen when nothing has been answered yet', () => {
    expect(play(...atName, restart)).toMatchObject({ phase: 'idle', values: {} });
    expect(play(START, 'हिंदी', restart).phase).toBe('idle');
  });

  it('asks first when answers would be lost; yes clears them', () => {
    const asked = play(...filled, restart);
    expect(asked).toMatchObject({ leaving: true, phase: 'field' });
    expect(asked.turn).toMatchObject({ say: P.leaveAsk, listen: true });
    expect(reduce(asked, { type: 'YES' })).toMatchObject({ phase: 'idle', values: {}, leaving: false });
    expect(play(...filled, restart, 'हाँ जी')).toMatchObject({ phase: 'idle', values: {} });
  });

  it('no, or another button, carries on with the same question and keeps the answers', () => {
    const back = play(...filled, restart, { type: 'NO' });
    expect(back).toMatchObject({ leaving: false, phase: 'field', fieldId: 'account' });
    expect(back.values.name).toBeTruthy();
    expect(play(...filled, restart, 'नहीं')).toMatchObject({ leaving: false, fieldId: 'account' });
    expect(play(...filled, restart, { type: 'COMMAND', command: { type: 'repeat' } })).toMatchObject({ leaving: false, fieldId: 'account' });
  });

  it('an unclear answer asks again instead of guessing', () => {
    const again = play(...filled, restart, 'पता नहीं');
    expect(again).toMatchObject({ leaving: true, values: { name: expect.anything() } });
    expect(again.turn.say.hi).toContain(P.leaveAsk.hi);
  });

  it('can be said: "नया फ़ॉर्म" and "शुरू से" are commands, a whole answer only', () => {
    expect(play(...filled, 'नया फ़ॉर्म')).toMatchObject({ leaving: true });
    expect(play(...filled, 'शुरू से करो')).toMatchObject({ leaving: true });
  });
});

describe('income follow-up questions (Re-KYC)', () => {
  const atIncome = [START, 'हिंदी', 'हाँ', 'री-केवाईसी', { type: 'EDIT', fieldId: 'income' }];

  it('asks "महीने का या साल का?" for a bare amount under one lakh, then reads back the yearly amount', () => {
    const asked = play(...atIncome, 'दस हज़ार');
    expect(asked).toMatchObject({ fieldId: 'income', step: 'ask', attempts: 0, clarify: { kind: 'period', fieldId: 'income' } });
    expect(asked.turn.say.hi).toBe('महीने का या साल का?');
    const confirm = play(...atIncome, 'दस हज़ार', 'महीने का');
    expect(confirm).toMatchObject({ step: 'confirm', clarify: null, pending: { value: '1_3l' } });
    expect(confirm.turn.say.hi).toContain('दस हज़ार, महीने का, यानी साल का एक लाख बीस हज़ार, एक से तीन लाख');
  });

  it('per day: asks the days, then multiplies', () => {
    expect(play(...atIncome, 'दिहाड़ी चार सौ').turn.say.hi).toBe('महीने में लगभग कितने दिन काम मिलता है?');
    expect(play(...atIncome, 'दिहाड़ी चार सौ', 'बीस दिन')).toMatchObject({ step: 'confirm', pending: { value: '50k_1l' } });
  });

  it('"दोबारा" repeats the follow-up question; an unclear answer to it counts as a failed try', () => {
    const asked = play(...atIncome, 'दस हज़ार');
    expect(reduce(asked, { type: 'COMMAND', command: { type: 'repeat' } }).turn.say.hi).toBe('महीने का या साल का?');
    const again = play(...atIncome, 'दस हज़ार', 'पता नहीं');
    expect(again).toMatchObject({ attempts: 1, clarify: { kind: 'period' } });
    expect(again.turn.say.hi).toBe('महीने का या साल का?');
  });

  it('a button tap or another field drops the follow-up', () => {
    expect(play(...atIncome, 'दस हज़ार', { type: 'ANSWER', alternatives: ['option:lt50k'], via: 'button' })).toMatchObject({ step: 'confirm', pending: { value: 'lt50k' } });
    expect(play(...atIncome, 'दस हज़ार', { type: 'EDIT', fieldId: 'occupation' })).toMatchObject({ fieldId: 'occupation', clarify: null });
  });

  it('a correction at the read-back can ask the period too', () => {
    const asked = play(...atIncome, 'दो लाख', 'बीस हज़ार'); // a new value at the read-back, without नहीं
    expect(asked).toMatchObject({ step: 'ask', clarify: { kind: 'period', min: 20000 } });
  });
});

describe('the FD address in parts', () => {
  const toHouse = [START, 'हिंदी', 'हाँ', 'एफडी', 'सुनीता देवी', 'हाँ', '15 मार्च 1958', 'हाँ', 'महिला', 'हाँ', '9876543210', 'हाँ'];
  const SAID = 'गली हमारी गली नहीं है, हमारा घर, हमारा गांव बलेवा में है, एंड साथ में हमारे घर नंबर 414 है';

  it('the real test sentence: house and village filled, gali empty, read back together, then the district', () => {
    expect(play(...toHouse).fieldId).toBe('house');
    const confirm = play(...toHouse, SAID);
    expect(confirm).toMatchObject({ step: 'confirm', pending: { display: 'HOUSE NO 414, VILLAGE BALEVA' } });
    expect(confirm.turn.say.hi).toBe('आपने कहा: मकान नंबर 414, गाँव बलेवा। सही है?');
    const next = play(...toHouse, SAID, 'हाँ');
    expect(next.fieldId).toBe('district'); // gali and village are not asked
    expect(next.values).toMatchObject({
      house: { value: '414', part: 'HOUSE NO 414', via: 'voice' },
      gali: { value: null, via: 'skip' },
      village: { value: 'BALEVA', part: 'VILLAGE BALEVA' },
    });
    expect(next.values.house.text).toBe(SAID); // what was heard is kept only as the heard text, never as the value
  });

  it('"नहीं है" at the optional gali or house question skips it; at the required village it asks again', () => {
    const atGali = [...toHouse, '414', 'हाँ'];
    expect(play(...atGali).fieldId).toBe('gali');
    const skipped = play(...atGali, 'नहीं है');
    expect(skipped).toMatchObject({ fieldId: 'village', values: { gali: { value: null, via: 'skip' } } });
    // Many village houses have no number.
    expect(play(...toHouse, 'घर नंबर नहीं है')).toMatchObject({ fieldId: 'gali', values: { house: { value: null, via: 'skip' } } });
    expect(play(...toHouse, 'नहीं है')).toMatchObject({ fieldId: 'gali', values: { house: { value: null, via: 'skip' } } });
    const atVillage = [...toHouse, 'नहीं है', 'नहीं है'];
    expect(play(...atVillage).fieldId).toBe('village');
    expect(play(...atVillage, 'नहीं है')).toMatchObject({ fieldId: 'village', step: 'ask', notice: P.required });
  });

  it('only the village said at the house question: the village is kept and the house asked again', () => {
    const confirm = play(...toHouse, 'हम बलेवा गांव में रहते हैं');
    expect(confirm.turn.say.hi).toBe('आपने कहा: गाँव बलेवा। सही है?');
    const next = play(...toHouse, 'हम बलेवा गांव में रहते हैं', 'हाँ');
    expect(next).toMatchObject({ fieldId: 'house', step: 'ask', values: { village: { value: 'BALEVA' } } });
    expect(next.values.house).toBeUndefined();
  });

  it('"नहीं" to the combined read-back keeps none of it', () => {
    const state = play(...toHouse, SAID, 'नहीं');
    expect(state).toMatchObject({ fieldId: 'house', step: 'ask', attempts: 1 });
    expect(['house', 'gali', 'village'].some((id) => id in state.values)).toBe(false);
  });

  it('a part already confirmed is never overwritten by a later answer', () => {
    const atDistrict = [...toHouse, SAID, 'हाँ'];
    const state = play(...atDistrict, 'जिला सीतापुर गांव रामपुर', 'हाँ');
    expect(state.values.village.value).toBe('BALEVA');
    expect(state.values.district.value).toBe('SITAPUR');
    expect(state.fieldId).toBe('pin');
  });

  it('the PIN can come in the same answer; only the part not mentioned is asked; the address prints joined', () => {
    const said = 'घर नंबर 414 गांव बलेवा जिला सीतापुर पिन कोड दो छह एक शून्य शून्य एक';
    const filled = play(...toHouse, said, 'हाँ');
    expect(filled.fieldId).toBe('gali'); // not mentioned: still asked
    expect(filled.values).toMatchObject({ house: { value: '414' }, village: { value: 'BALEVA' }, district: { value: 'SITAPUR' }, pin: { value: '261001' } });
    const next = play(...toHouse, said, 'हाँ', 'नहीं है');
    expect(next.fieldId).toBe('account'); // the PIN is already there

    const fd = getForm(FORMS, 'fd');
    const rows = assertPrintable(printRows(fd, next.values, NOW));
    const cell = (id) => rows.flat().find((c) => c.id === id);
    expect(cell('address_line').text).toBe('HOUSE NO 414, VILLAGE BALEVA, DISTRICT SITAPUR');
    expect(cell('pin').boxes.join('')).toBe('261001');
  });
});
