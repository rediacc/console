/**
 * instant-recovery, row `healthChecked`: the restore waits until each service of the copy passes its health check,
 * and afterwards one command shows that health again whenever it is run.
 * Rows review r3: the health-check list repeated failover-testing's (instant r1/r2, failover r1/r2); this row is
 * re-angled to "again at any time": the same check marks repeat along a time line.
 * Level 2 (r5): the time line is a neutral axis with 20-unit ticks (axes are neutral; blue is data moving), joined to
 * the copy by a plain link.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// Each run of the command, along the time line: a pass mark above its tick.
const RUNS = [184, 248, 312, 360] as const;
const runs: NodeSpec[] = RUNS.map((x, i) => ({
  id: `run-${i}`,
  kind: 'check',
  x: x - 12,
  y: 72,
  size: 24,
  role: 'pass',
}));

export const scene: Scene = {
  id: 'restore-health-gate',
  w: 400,
  h: 225,
  nodes: [
    // The restored copy and its three services.
    {
      id: 'copy',
      kind: 'card',
      x: 16,
      y: 64,
      w: 112,
      h: 96,
      role: 'copy',
      children: ['service-a', 'service-b', 'service-c'],
    },
    { id: 'service-a', kind: 'block', x: 32, y: 76, role: 'copy', strong: true },
    { id: 'service-b', kind: 'block', x: 32, y: 100, role: 'copy', strong: true },
    { id: 'service-c', kind: 'block', x: 32, y: 124, role: 'copy', strong: true },
    // The command, run at any time: one tick per run, every service healthy each time.
    {
      id: 'when',
      kind: 'axis',
      x: 152,
      y: 104,
      w: 224,
      ticks: [...RUNS],
      tick: 20,
      role: 'neutral',
    },
    ...runs,
  ],
  edges: [{ id: 'check', from: 'copy', to: 'when', means: 'links', side: 'right', head: false }],
  labels: [],
  legend: [
    { role: 'copy', text: 'The restored copy and its services' },
    { role: 'neutral', text: 'One command, run whenever you ask' },
    { role: 'pass', mark: 'tick', text: 'Every service healthy, each time' },
  ],
  timeline: [],
  description:
    'The restored copy with its services on the left; along a time line to its right, the same health command runs again and again, and every run shows each service healthy.',
};
