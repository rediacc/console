/**
 * The video poster's strip of /for-ctos (SPSolutionVideo.astro). It draws what the page says and no more:
 * A restore is rehearsed again and again, so it is known to work.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-for-ctos',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 20,
      w: 96,
      h: 72,
      role: 'neutral',
    },
    {
      id: 'drill',
      kind: 'machine',
      x: 152,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
    },
    {
      id: 'run-1',
      kind: 'check',
      x: 280,
      y: 40,
      size: 32,
      role: 'pass',
    },
    {
      id: 'run-2',
      kind: 'check',
      x: 316,
      y: 40,
      size: 32,
      role: 'pass',
    },
    {
      id: 'run-3',
      kind: 'check',
      x: 352,
      y: 40,
      size: 32,
      role: 'pass',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'drill',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A restore is rehearsed again and again, so it is known to work.',
};
