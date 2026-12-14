/**
 * rapid-recovery, row `sixtyThreeSeconds`: a 4 GB repository came back from the store onto a fresh server in 63
 * seconds, then the restore waits for the services' health checks. The restore bar runs from the first tick to the
 * second, 4 units a second (252 units for 63 s), so the time is drawn on the axis, not counted from ticks.
 * Source of both figures: Rediacc's own disaster-recovery test, October 2026 (the row copy and the instant-recovery
 * mechanism note cite it).
 * Rows review r3: "63 s is not in the picture; you have to count ticks". Now two ticks mark start and 63 seconds.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

// 4 units per second: 63 s is 252 units from the start tick at x = 16.
const START = 16;
const RESTORED = START + 63 * 4;

export const scene: Scene = {
  id: 'restore-measured',
  w: 400,
  h: 225,
  nodes: [
    // 4 GB in the store, onto a fresh server.
    { id: 'store', kind: 'store', x: 16, y: 24, w: 128, h: 64, role: 'neutral', lock: 'closed' },
    { id: 'server', kind: 'machine', x: 288, y: 24, w: 96, h: 64, role: 'neutral' },
    // The restore, start tick to the 63-second tick; then it waits for the health checks.
    { id: 'restore', kind: 'bar', x: START, y: 128, w: RESTORED - START, role: 'flow' },
    { id: 'waits', kind: 'gap', x: RESTORED + 12, y: 128, role: 'warn' },
    {
      id: 'time',
      kind: 'axis',
      x: START,
      y: 152,
      w: 368,
      ticks: [START, RESTORED],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [{ id: 'restore-flow', from: 'store', to: 'server', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'neutral', text: '4 GB, store to a fresh server' },
    { role: 'flow', text: 'Restored in 63 seconds, tick to tick' },
    { role: 'warn', text: 'Then it waits for the health checks' },
  ],
  timeline: [],
  description:
    'A 4 GB repository flows from the store onto a fresh server; below, the restore bar runs from the start tick to a second tick at 63 seconds, and a pause after it is the wait for the health checks.',
  figures: ['4 GB', '63 seconds'],
};
