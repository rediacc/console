/**
 * failover-testing, row `cleanup`: the drill copy lives on the standby machine, apart from production, and is deleted
 * when the check is finished.
 * Rows review r3: "separate is not shown because production is absent"; and the freed-disk bars repeated
 * infrastructure-costs r2 and safe-os r3.
 * Level 2 (r5): the deleted drill copy is `removed` (the kit's one strike, grey), not a struck purple card.
 * Rows review r5: "repeats r1" (production and the standby as two boxes, the drill copy on the standby). Re-angled to
 * time: two lanes on one time line. The live app's lane runs the whole width; the drill copy's lane, apart from it,
 * runs only from the drill's start tick to the check's end tick, and the copy is struck right after: deleted.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const START = 96;
const DONE = 288;

export const scene: Scene = {
  id: 'standby-disk-freed',
  w: 400,
  h: 225,
  nodes: [
    // The live app serves the whole time.
    { id: 'live', kind: 'bar', x: 16, y: 44, w: 368, h: 20, role: 'live' },
    // The drill copy, in its own lane: only while the check runs.
    { id: 'drill', kind: 'bar', x: START, y: 108, w: DONE - START, h: 20, role: 'copy' },
    // Deleted when the check is done.
    { id: 'deleted', kind: 'block', x: DONE + 12, y: 108, role: 'neutral', state: 'removed' },
    // Time: the drill starts at the first tick, the check is done at the second.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 164,
      w: 368,
      ticks: [START, DONE],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'live', text: 'The live app, serving the whole time' },
    { role: 'copy', text: 'The drill copy, apart, while the check runs' },
    { role: 'neutral', line: 'struck', text: 'Deleted when the check is done' },
  ],
  timeline: [],
  description:
    'Two lanes on one time line: the live app serves across the whole width; apart from it, the drill copy exists only from the drill start to the end of the check, and is struck right after: deleted when done.',
};
