/**
 * rapid-recovery, row `sixtyThreeSeconds`: a 4 GB repository came back from the store onto a fresh server in 63
 * seconds, then the restore waits for the services' health checks. The restore bar runs from the first tick to the
 * second, 4 units a second (252 units for 63 s), so the time is drawn on the axis, not counted from ticks.
 * Source of both figures: Rediacc's own disaster-recovery test, October 2026 (the row copy and the instant-recovery
 * mechanism note cite it).
 * Rows review r3: "63 s is not in the picture; the ticks have to be counted". Now two ticks mark start and 63 seconds.
 * Rows review r4: "4 GB and 63 s appear only in the legend". Both are drawn: the store holds four blocks, one per GB,
 * and the bar's length is the 63 seconds between the two ticks.
 * Rows review r5 (sonnet: "a timing bar with no units"): the axis carries a tick every 10 seconds (40 units) from the
 * start to 70; the bar ends between the 60 and 70 ticks, at 63. The legend names the unit.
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
    // 4 GB in the store, one block per GB, onto a fresh server.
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
    // The restore, start tick to the 63-second tick; then it waits for the health checks.
    { id: 'restore', kind: 'bar', x: START, y: 128, w: RESTORED - START, h: 20, role: 'flow' },
    { id: 'waits', kind: 'gap', x: RESTORED + 12, y: 128, w: 24, h: 20, role: 'warn' },
    {
      id: 'time',
      kind: 'axis',
      x: START,
      y: 160,
      w: 368,
      ticks: Array.from({ length: 8 }, (_, i) => START + i * 40),
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [{ id: 'restore-flow', from: 'store', to: 'server', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'neutral', text: '4 GB, one block per GB' },
    { role: 'flow', text: 'Restored in 63 seconds; ticks every 10 s' },
    { role: 'warn', mark: 'pause', text: 'Then it waits for the health checks' },
  ],
  timeline: [],
  description:
    'A 4 GB repository, four blocks of one GB each, comes back from the store onto a fresh server; below, the restore bar runs along a time axis with a tick every ten seconds and ends at 63 seconds, between the 60 and 70 ticks, and a pause after it is the wait for the health checks.',
  figures: [
    { text: '4 GB', drawn: 'gigabytes' },
    { text: '63 seconds', drawn: 'restore' },
  ],
};
