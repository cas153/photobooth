/**
 * Countdown with a beep for every displayed number (3, 2, 1), followed by the
 * completion callback; the caller plays the shutter sound when it captures.
 * Exposes start/cancel + the remaining number for UI.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { playBeep, unlockAudio } from '../lib/sound';

export interface UseCountdownOptions {
  seconds: number;
  onComplete: () => void;
}

export interface CountdownController {
  /** Remaining seconds, or null when idle. */
  remaining: number | null;
  running: boolean;
  start: () => void;
  cancel: () => void;
}

export function useCountdown({ seconds, onComplete }: UseCountdownOptions): CountdownController {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);
  const runningRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  const cancel = useCallback(() => {
    runningRef.current = false;
    clearTimers();
    setRemaining(null);
    setRunning(false);
  }, [clearTimers]);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(() => {
    if (runningRef.current) return;
    unlockAudio();
    clearTimers();
    runningRef.current = true;
    setRunning(true);
    const total = Math.max(1, seconds);
    setRemaining(total);
    playBeep(total); // beep at N

    for (let i = 1; i < total; i++) {
      timers.current.push(
        window.setTimeout(() => {
          setRemaining(total - i);
          playBeep(total - i); // beep at N-i (including 1)
        }, i * 1000),
      );
    }

    timers.current.push(
      window.setTimeout(() => {
        runningRef.current = false;
        setRemaining(null);
        setRunning(false);
        onCompleteRef.current();
      }, total * 1000),
    );
  }, [seconds, clearTimers]);

  return { remaining, running, start, cancel };
}
