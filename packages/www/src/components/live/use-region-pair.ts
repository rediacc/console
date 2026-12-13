/**
 * The move chats' machine pair in the browser: the server's fixed pair on the first render (so hydration
 * matches), a drawn pair right after mount, and a new one each time `playKey` starts a new play.
 */
import { useEffect, useState } from 'react';
import { drawPair, FIXED_PAIR, type RegionPair } from './regions';

export function useRegionPair(playKey: unknown): RegionPair {
  const [pair, setPair] = useState<RegionPair>(FIXED_PAIR);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `playKey` is the redraw signal
  useEffect(() => {
    setPair(drawPair());
  }, [playKey]);
  return pair;
}
