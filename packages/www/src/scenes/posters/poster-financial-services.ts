/**
 * The video poster's strip of /financial-services (SPSolutionVideo.astro). It draws what the page says and no more:
 * The recovery test restores beside production; production keeps serving.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-financial-services',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'production',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 104,
      h: 80,
      role: 'live',
    },
    {
      id: 'beside',
      kind: 'region',
      x: 164,
      y: 16,
      w: 220,
      h: 80,
      role: 'copy',
      children: ['store', 'test'],
    },
    {
      id: 'store',
      kind: 'store',
      x: 176,
      y: 32,
      w: 72,
      h: 48,
      role: 'neutral',
    },
    {
      id: 'test',
      kind: 'machine',
      x: 292,
      y: 28,
      w: 80,
      h: 56,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'test',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The recovery test restores beside production; production keeps serving.',
};
