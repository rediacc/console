/**
 * Autoplay of a live picture with a step control (StepNav.tsx): any step the visitor takes pauses it, and it
 * resumes after `IDLE_MS` without one; the pause button pauses until play is pressed. Under
 * prefers-reduced-motion nothing plays by itself; the control still steps.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Idle time after a step before autoplay resumes. */
export const IDLE_MS = 8000;

export type AutoplayMode = 'auto' | 'idle' | 'paused';

export interface Autoplay {
  /** Autoplay runs now. */
  auto: boolean;
  mode: AutoplayMode;
  /** The visitor took a step: pause, and resume after the idle time. */
  interact: () => void;
  /** The pause or play button. */
  toggle: () => void;
  /** Play now (a chat picked from the sidebar starts playing). */
  resume: () => void;
}

export function useAutoplay(reduced: boolean): Autoplay {
  const [mode, setMode] = useState<AutoplayMode>('auto');
  const timer = useRef<number | undefined>(undefined);
  const clear = useCallback(() => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(() => clear, [clear]);

  const interact = useCallback(() => {
    clear();
    setMode((m) => (m === 'paused' ? m : 'idle'));
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setMode((m) => (m === 'idle' ? 'auto' : m));
    }, IDLE_MS);
  }, [clear]);

  const toggle = useCallback(() => {
    clear();
    setMode((m) => (m === 'auto' ? 'paused' : 'auto'));
  }, [clear]);

  const resume = useCallback(() => {
    clear();
    setMode('auto');
  }, [clear]);

  return { auto: !reduced && mode === 'auto', mode, interact, toggle, resume };
}
