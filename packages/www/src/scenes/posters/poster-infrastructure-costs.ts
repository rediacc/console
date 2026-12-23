/**
 * The video poster's strip of /infrastructure-costs (SPSolutionVideo.astro). It draws what the page says and no more:
 * A copy is made for a test and deleted after it, instead of an environment that is always on.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-infrastructure-costs',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'always-on',
      kind: 'bar',
      x: 16,
      y: 20,
      w: 368,
      h: 20,
      role: 'neutral',
    },
    {
      id: 'test-1',
      kind: 'bar',
      x: 40,
      y: 56,
      w: 48,
      h: 20,
      role: 'copy',
    },
    {
      id: 'test-2',
      kind: 'bar',
      x: 168,
      y: 56,
      w: 72,
      h: 20,
      role: 'copy',
    },
    {
      id: 'test-3',
      kind: 'bar',
      x: 312,
      y: 56,
      w: 40,
      h: 20,
      role: 'copy',
    },
    {
      id: 'month',
      kind: 'axis',
      x: 16,
      y: 76,
      w: 368,
      ticks: [16, 108, 200, 292, 384],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'A copy is made for a test and deleted after it, instead of an environment that is always on.',
};
