/**
 * continuous-security-testing, row `schedule` and the page's mechanism picture: the check runs again and again on the
 * customer's schedule over the running containers; most runs find no match, one run finds a running version that an
 * advisory names. Rows review r4: the schedule's hairline ticks vanished at 390; the axis is neutral with 20-unit
 * ticks, and the run marks are 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'continuous-security-testing',
  w: 400,
  h: 225,
  nodes: [
    // The schedule: one tick per run.
    {
      id: 'schedule',
      kind: 'axis',
      x: 16,
      y: 32,
      w: 368,
      ticks: [64, 152, 240, 328],
      tick: 20,
      role: 'neutral',
    },
    { id: 'run-1', kind: 'check', x: 52, y: 80, size: 24, role: 'pass' },
    { id: 'run-2', kind: 'check', x: 140, y: 80, size: 24, role: 'pass' },
    { id: 'run-3', kind: 'check', x: 228, y: 80, size: 24, role: 'pass' },
    { id: 'run-4', kind: 'cross', x: 316, y: 80, size: 24, role: 'danger' },
    // The running containers each run reads.
    {
      id: 'containers',
      kind: 'card',
      x: 16,
      y: 140,
      w: 368,
      h: 56,
      role: 'live',
      children: ['versions'],
    },
    { id: 'versions', kind: 'row', x: 32, y: 156, count: 12, role: 'live' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Each tick: one run on your schedule' },
    { role: 'pass', mark: 'tick', text: 'No match' },
    { role: 'danger', mark: 'cross', text: 'A running version matches an advisory' },
  ],
  timeline: [],
  description:
    'A schedule line with four runs over the running containers below: three runs find no match, the fourth finds a running version that an advisory names.',
};
