/**
 * continuous-security-testing, row `schedule` and the page's mechanism picture: the check runs again and again on the
 * customer's schedule over the running containers; most runs find no match, one run finds a running version that an
 * advisory names.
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
      y: 40,
      w: 368,
      ticks: [64, 152, 240, 328],
      role: 'flow',
    },
    { id: 'run-1', kind: 'check', x: 56, y: 84, role: 'pass' },
    { id: 'run-2', kind: 'check', x: 144, y: 84, role: 'pass' },
    { id: 'run-3', kind: 'check', x: 232, y: 84, role: 'pass' },
    { id: 'run-4', kind: 'cross', x: 320, y: 84, role: 'danger' },
    // The running containers each run reads.
    {
      id: 'containers',
      kind: 'card',
      x: 16,
      y: 144,
      w: 368,
      h: 52,
      role: 'live',
      children: ['versions'],
    },
    { id: 'versions', kind: 'row', x: 32, y: 160, count: 12, role: 'live' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'flow', text: 'Each run on your schedule' },
    { role: 'pass', text: 'No match' },
    { role: 'danger', text: 'A running version matches an advisory' },
  ],
  timeline: [],
  description:
    'A schedule line with four runs over the running containers below: three runs find no match, the fourth finds a running version that an advisory names.',
};
