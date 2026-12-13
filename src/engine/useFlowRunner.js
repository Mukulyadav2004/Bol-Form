import { useEffect, useRef, useState } from 'react';
import { createRunner } from './runner.js';

/**
 * Runs each new turn of the reducer through speech.js (see runner.js) and returns the live status:
 * { mode: 'idle' | 'speaking' | 'listening', interim }.
 */
export function useFlowRunner(state, dispatch, speech, { print = () => window.print(), pushToTalk = false, earlyMic = false, onTiming = null, beforeAnswer = null } = {}) {
  const [status, setStatus] = useState({ mode: 'idle', interim: '' });
  const printRef = useRef(print);
  printRef.current = print; // the latest one (demo mode doesn't open the print dialog by itself)
  const pttRef = useRef(pushToTalk);
  pttRef.current = pushToTalk; // read at the end of each question
  const beforeRef = useRef(beforeAnswer);
  beforeRef.current = beforeAnswer; // the LLM step: the latest one (the AI toggle can change it)
  const runner = useRef(null);
  if (!runner.current) {
    runner.current = createRunner({
      speech,
      dispatch,
      print: () => printRef.current(),
      onStatus: setStatus,
      pushToTalk: () => pttRef.current,
      earlyMic,
      onTiming,
      beforeAnswer: (action) => (beforeRef.current ? beforeRef.current(action) : null),
    });
  }

  const { turn, lang } = state;
  useEffect(() => {
    runner.current.run(turn, lang);
    // Only a new turn id starts new speech; lang is read as it was when the turn was made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn?.id]);

  useEffect(() => () => runner.current.stop(), []);

  // Push-to-talk: press() opens the mic for the waiting question, release() ends the answer.
  // answer(): the Inspector's typed transcript, through the same LLM step as a spoken answer.
  return { ...status, press: runner.current.press, release: runner.current.release, answer: runner.current.answer };
}
