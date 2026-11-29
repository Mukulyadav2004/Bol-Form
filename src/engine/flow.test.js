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
