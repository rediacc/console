/**
 * The video poster's strip of /failover-testing (SPSolutionVideo.astro). It draws what the page says and no more:
 * The failover is rehearsed on a standby before it is needed.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-failover-testing',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'primary',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 104,
      h: 80,
      role: 'live',
    },
    {
      id: 'rehearsal',
      kind: 'region',
      x: 216,
      y: 16,
      w: 168,
      h: 80,
      role: 'copy',
      children: ['standby', 'passed'],
    },
    {
      id: 'standby',
      kind: 'machine',
      x: 228,
      y: 28,
      w: 80,
      h: 56,
      role: 'copy',
    },
    {
      id: 'passed',
      kind: 'check',
      x: 328,
      y: 36,
      size: 40,
      role: 'pass',
    },
  ],
  edges: [
    {
      id: 'fail-over',
      from: 'primary',
      to: 'standby',
      means: 'moves-data',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The failover is rehearsed on a standby before it is needed.',
};
