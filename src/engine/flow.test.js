import { describe, it, expect } from 'vitest';
import { initialState, reduce, P, join } from './flow.js';
import { FORMS } from '../forms/index.js';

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
    expect(state.turn.say).toEqual(join(P.notUnderstood, P.language));
    expect(state.turn.id).toBe(2);
  });

  it('accepts the language from a big button', () => {
    expect(play(START, { type: 'SET_LANG', lang: 'en' })).toMatchObject({ phase: 'consent', lang: 'en' });
  });

  it('moves on to the form choice when consent is given', () => {
    for (const yes of ['हाँ', 'जी हाँ', 'ठीक है', 'yes', { type: 'YES' }]) {
      const state = play(START, 'हिंदी', yes);
      expect(state.phase).toBe('choose_form');
      expect(state.turn.say.hi).toContain('पैसे निकालने की पर्ची');
    }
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
    expect(state.turn.say).toEqual(join(P.sayYesNo, P.consent));
  });

  it('repeats the question on "दोबारा" without counting it as an answer', () => {
    const state = play(START, 'हिंदी', 'दोबारा');
    expect(state.phase).toBe('consent');
    expect(state.turn.say).toEqual(P.consent);
  });

  it.each(['पैसे निकालने की पर्ची', 'पर्ची', 'withdrawal'])('form "%s" opens the withdrawal slip at the name', (said) => {
    const state = play(START, 'हिंदी', 'हाँ', said);
    expect(state).toMatchObject({ phase: 'field', formId: 'withdrawal', fieldId: 'name', step: 'ask' });
    expect(state.turn.say.hi).toBe('खाताधारक का पूरा नाम बताइए।');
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

const atName = [START, 'हिंदी', 'हाँ', 'पर्ची'];
const keypad = (digits) => ({ type: 'ANSWER', alternatives: [digits], via: 'keypad' });
const typed = (text) => ({ type: 'ANSWER', alternatives: [text], via: 'typed' });
const silence = { type: 'RECOG_ERROR', error: { code: 'no-speech', retry: true, message: { hi: 'आवाज़ नहीं आई, कृपया बोलिए।', en: 'No sound.' } } };
const blocked = { type: 'RECOG_ERROR', error: { code: 'not-allowed', retry: false, message: { hi: 'माइक की अनुमति नहीं है।', en: 'Mic blocked.' } } };

describe('field loop: ASK → LISTEN → CONFIRM', () => {
  it('reads a name back from what was heard, and shows it in capitals', () => {
    const state = play(...atName, 'मेरा नाम रमेश कुमार है');
    expect(state).toMatchObject({ phase: 'field', fieldId: 'name', step: 'confirm' });
    expect(state.pending).toMatchObject({ value: 'RAMESH KUMAR', display: 'RAMESH KUMAR', via: 'voice' });
    expect(state.turn.say.hi).toBe('आपने कहा: रमेश कुमार। सही है?');
    expect(state.turn.listen).toBe(true);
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
    expect(state.turn.say.hi).toBe('स्क्रीन पर लिखा नंबर देखिए। सही है?');
    expect(state.turn.say.hi).not.toMatch(/\d/);
  });

  it('reads an amount back in words and a mobile number digit by digit', () => {
    const amount = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'डेढ़ लाख');
    expect(amount.pending.value).toBe(150000);
    expect(amount.turn.say.hi).toBe('आपने कहा: एक लाख पचास हज़ार रुपये। सही है?');
    const mobile = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', '98765 43210');
    expect(mobile.turn.say.hi).toBe('आपने कहा: नौ, आठ, सात, छह, पाँच, चार, तीन, दो, एक, शून्य। सही है?');
  });

  it('fills the whole slip and reaches review', () => {
    const state = play(...atName, 'रमेश कुमार', 'हाँ', keypad('123456789012'), 'हाँ', 'पाँच हज़ार', 'हाँ', '9876543210', 'हाँ');
    expect(state.phase).toBe('review');
    expect(Object.keys(state.values)).toEqual(['name', 'account', 'amount', 'mobile']);
    expect(state.values.amount.value).toBe(5000);
    expect(state.turn.say.hi).toBe('ठीक है। फ़ॉर्म भर गया।');
  });

  it('says "आपने लिखा" for a typed answer', () => {
    const state = play(...atName, typed('Ramesh Kumar'));
    expect(state.pending).toMatchObject({ value: 'RAMESH KUMAR', via: 'typed' });
    expect(state.turn.say.hi).toBe('आपने लिखा: Ramesh Kumar। सही है?');
  });

  it('confirms with the big buttons too', () => {
    const yes = play(...atName, 'रमेश कुमार', { type: 'YES' });
    expect(yes.fieldId).toBe('account');
    const no = play(...atName, 'रमेश कुमार', { type: 'NO' });
    expect(no).toMatchObject({ fieldId: 'name', step: 'ask', attempts: 1, pending: null });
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
    expect(state.turn.say.hi).toBe('कृपया हाँ या नहीं बोलिए। आपने कहा: पाँच हज़ार रुपये। सही है?');
  });
});

describe('silence and recognition errors', () => {
  it('says "आवाज़ नहीं आई" and asks again after one silence', () => {
    const state = play(...atName, silence);
    expect(state).toMatchObject({ silences: 1, typedOpen: false });
    expect(state.turn.say.hi).toBe('आवाज़ नहीं आई, कृपया बोलिए। खाताधारक का पूरा नाम बताइए।');
    expect(state.turn.listen).toBe(true);
  });

  it('stops the mic and opens the typed box after two silences in a row', () => {
    const state = play(...atName, silence, silence);
    expect(state).toMatchObject({ silences: 2, typedOpen: true });
    expect(state.turn.listen).toBe(false);
  });

  it('resets the silence count when something is heard', () => {
    expect(play(...atName, silence, 'रमेश कुमार', silence).silences).toBe(1);
  });

  it('turns the mic off when it is blocked, but keeps talking and takes typed answers', () => {
    const state = play(...atName, blocked);
    expect(state).toMatchObject({ micOff: true, typedOpen: true });
    expect(state.turn).toMatchObject({ say: { hi: 'माइक की अनुमति नहीं है।' }, listen: false });
    const next = play(...atName, blocked, typed('Ramesh Kumar'), { type: 'YES' }, keypad('123456789012'), { type: 'YES' });
    expect(next.fieldId).toBe('amount');
    expect(next.turn.listen).toBe(false);
  });

  it('tries the mic again from the mic button, without repeating the question', () => {
    const state = play(...atName, blocked, { type: 'LISTEN' });
    expect(state).toMatchObject({ micOff: false, silences: 0 });
    expect(state.turn).toMatchObject({ say: null, listen: true });
    expect(state.prompt).toEqual({ hi: 'माइक की अनुमति नहीं है।', en: 'Mic blocked.' });
  });

  it('closes the mic when the typed box is opened', () => {
    const state = play(...atName, { type: 'OPEN_TYPED' });
    expect(state).toMatchObject({ typedOpen: true });
    expect(state.turn).toMatchObject({ say: null, listen: false });
  });
});
