/**
 * rapid-recovery, row `sixtyThreeSeconds` (the key is older than the second run): a 4 GB repository came back from the
 * store in about 2 to 3 minutes, then a restore waits for the services' health checks. Two bars, one per recorded restore of
 * October 2026 (agent/plans/PLAN-backup-program.md), each the whole command: 107 s onto a fresh server and 160 s onto a
 * busy one (63 s and 128 s of them the restore step itself), both before the apps were started. The row copy and the
 * instant-recovery mechanism note cite them.
 * The time is drawn on the axis, not counted from the legend: 2 units a second, a tick every 20 seconds. The store holds
 * four blocks, one per GB.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const START = 16;
const UNITS_PER_SECOND = 2;
// The kit's grid is 4 units, 2 seconds here, so 107 s is drawn as 108.
const FIRST = 108 * UNITS_PER_SECOND;
const SECOND = 160 * UNITS_PER_SECOND;

export const scene: Scene = {
  id: 'restore-measured',
  w: 400,
  h: 225,
  nodes: [
    // 4 GB in the store, one block per GB, onto a server.
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 24,
      w: 128,
      h: 64,
      role: 'neutral',
      children: ['gigabytes'],
    },
    { id: 'gigabytes', kind: 'row', x: 28, y: 52, count: 4, role: 'neutral' },
    { id: 'server', kind: 'machine', x: 288, y: 24, w: 96, h: 64, role: 'neutral' },
    // The two restores, from the start tick; then the wait for the health checks.
    { id: 'first', kind: 'bar', x: START, y: 104, w: FIRST, h: 20, role: 'flow' },
    { id: 'second', kind: 'bar', x: START, y: 132, w: SECOND, h: 20, role: 'flow' },
    { id: 'waits', kind: 'gap', x: START + SECOND + 12, y: 132, w: 24, h: 20, role: 'warn' },
    {
      id: 'time',
      kind: 'axis',
      x: START,
      y: 160,
      w: 368,
      ticks: Array.from({ length: 10 }, (_, i) => START + i * 20 * UNITS_PER_SECOND),
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [{ id: 'restore-flow', from: 'store', to: 'server', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'neutral', text: '4 GB, one block per GB' },
    { role: 'flow', text: 'About 2 to 3 minutes; ticks: 20 s' },
    { role: 'warn', mark: 'pause', text: 'Then it waits for the health checks' },
  ],
  timeline: [],
  description:
    'A 4 GB repository, four blocks of one GB each, comes back from the store onto a server; below, two restore bars run along a time axis with a tick every 20 seconds: one ends at 1 minute 47 seconds, the other at 2 minutes 40 seconds, and a pause after it is the wait for the health checks.',
  figures: [
    { text: '4 GB', drawn: 'gigabytes' },
    { text: '2 to 3 minutes', drawn: 'second' },
  ],
};
