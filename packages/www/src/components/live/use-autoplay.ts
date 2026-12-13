/**
 * Autoplay of a live picture with a step control (StepNav.tsx). A step the visitor takes pauses it, and it
 * stays paused until the play button is pressed (operator feedback: a step must not quietly start the
 * player again). The pause button pauses and plays. A chat picked from the sidebar plays. Under
 * prefers-reduced-motion nothing plays by itself; the control still steps.
 */
import { useCallback, useState } from 'react';

export type AutoplayMode = 'auto' | 'paused';

/** What the visitor did: took a step, pressed the play/pause button, or picked a chat to play. */
export type AutoplayEvent = 'step' | 'toggle' | 'resume';

/** The autoplay mode after an event; pure, so the rules are testable without a browser. */
export function nextAutoplayMode(mode: AutoplayMode, event: AutoplayEvent): AutoplayMode {
  if (event === 'step') return 'paused';
  if (event === 'resume') return 'auto';
  return mode === 'auto' ? 'paused' : 'auto';
}

export interface Autoplay {
  /** Autoplay runs now. */
  auto: boolean;
  mode: AutoplayMode;
  /** The visitor took a step: pause until play is pressed. */
  interact: () => void;
  /** The pause or play button. */
  toggle: () => void;
  /** Play now (a chat picked from the sidebar starts playing). */
  resume: () => void;
}

export function useAutoplay(reduced: boolean): Autoplay {
  const [mode, setMode] = useState<AutoplayMode>('auto');
  const interact = useCallback(() => setMode((m) => nextAutoplayMode(m, 'step')), []);
  const toggle = useCallback(() => setMode((m) => nextAutoplayMode(m, 'toggle')), []);
  const resume = useCallback(() => setMode((m) => nextAutoplayMode(m, 'resume')), []);
  return { auto: !reduced && mode === 'auto', mode, interact, toggle, resume };
}
