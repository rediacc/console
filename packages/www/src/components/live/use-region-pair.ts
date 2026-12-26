/**
 * The move chats' machine pair in the browser: ONE draw per play, shared by everything the play shows (the typed
 * question, the sent message, the card, the commands, the run picture's labels, the result and the recent's
 * title). The server's fixed pair renders first (so hydration matches), one pair is drawn right after mount, and
 * a new one only when a new play starts (`play` turns to a play's key, live-sequence.ts: the question about to
 * type); every other moment of the play keeps the pair (blind panel QC: the city changed between the typed and
 * the sent question).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { drawPair, FIXED_PAIR, type RegionPair } from './regions';

/**
 * Whether the pair is drawn again: at mount (`before` undefined), or when a play starts (`now` a play's key that
 * differs from the one before; null between plays' starts).
 */
export const drawsPair = (before: string | null | undefined, now: string | null): boolean =>
  before === undefined || (now !== null && now !== before);

/**
 * The pair, and the function the chat calls with its play's key on every change of it (a play's key, or null
 * between starts); the first call (the chat mounted) draws.
 */
export function useRegionPair(): [RegionPair, (play: string | null) => void] {
  const [pair, setPair] = useState<RegionPair>(FIXED_PAIR);
  const before = useRef<string | null | undefined>(undefined);
  const mark = useCallback((play: string | null) => {
    if (drawsPair(before.current, play)) setPair(drawPair());
    before.current = play;
  }, []);
  return [pair, mark];
}

/** A play's key in a state: the chat's index where its question is about to type, else null. */
export const playKeyOf = (state: { phase: string; n: number; chat?: number }): string | null =>
  state.phase === 'typing' && state.n === 0 ? String(state.chat ?? 0) : null;

/** Hands the pair hook the key of the state's play on each change of it (useRegionPair's `mark`). */
export function usePlayMark(mark: (play: string | null) => void, play: string | null): void {
  useEffect(() => mark(play), [mark, play]);
}
