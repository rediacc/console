/**
 * The scene ring's hooks (scene-progress.ts): the timer that moves a chat's timeline, resumable so a pause keeps the
 * state's remaining time, and the ring's segment for the state shown. Shared by the chats (LiveChatDemo.tsx) and the
 * home player's picture chats (TabChatDemo.tsx), so the ring and the scene it measures run on the one timer.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StepRing } from './StepNav';
import {
  leftAt,
  type PausedTimer,
  resumeDelay,
  type SceneTimeline,
  sceneSegment,
  sceneStartOf,
} from './scene-progress';

/**
 * Calls `fire` once `state` has shown for `delay` ms while `playing`. A pause keeps what was left of the delay, so
 * the same state resumes where it stopped; a new state waits its whole delay.
 */
export function useStateTimer<S>(state: S, playing: boolean, delay: number, fire: () => void) {
  const paused = useRef<PausedTimer<S> | undefined>(undefined);
  const fireRef = useRef(fire);
  fireRef.current = fire;
  useEffect(() => {
    if (!playing) return;
    const wait = resumeDelay(paused.current, state, delay);
    const startedAt = performance.now();
    paused.current = undefined;
    const timer = window.setTimeout(() => fireRef.current(), wait);
    return () => {
      window.clearTimeout(timer);
      paused.current = { state, left: leftAt(wait, startedAt, performance.now()) };
    };
  }, [playing, state, delay]);
}

/**
 * The ring's segment for the state shown: the scene starts where the timeline entered the caption beat, or on the
 * state a manual step (`manualState`, the state the step control set) or a chat switch landed on. Each state the
 * timer moves to draws its own segment (`key`); `running` pauses it with the timer.
 */
export function useSceneRing<S>(
  timeline: SceneTimeline<S>,
  state: S,
  manualState: S | undefined,
  running: boolean
): StepRing | undefined {
  const [track, setTrack] = useState({ state, start: state, key: 0 });
  let current = track;
  if (track.state !== state) {
    current = {
      state,
      start: sceneStartOf(timeline, track.start, track.state, state, manualState === state),
      key: track.key + 1,
    };
    setTrack(current);
  }
  const { start, key } = current;
  const segment = useMemo(() => sceneSegment(timeline, start, state), [timeline, start, state]);
  return segment ? { ...segment, key, running } : undefined;
}
