/**
 * The video poster's strip of /for-devops (SPSolutionVideo.astro). It draws what the page says and no more:
 * One command gives a developer a running copy of production.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-for-devops',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'terminal',
      kind: 'window',
      x: 16,
      y: 24,
      w: 88,
      h: 64,
      role: 'neutral',
    },
    {
      id: 'prod',
      kind: 'machine',
      x: 152,
      y: 16,
      w: 96,
      h: 80,
      role: 'live',
    },
    {
      id: 'mine',
      kind: 'machine',
      x: 296,
      y: 16,
      w: 88,
      h: 80,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'ask',
      from: 'terminal',
      to: 'prod',
      means: 'links',
    },
    {
      id: 'copy',
      from: 'prod',
      to: 'mine',
      means: 'creates-copy',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'One command gives a developer a running copy of production.',
};
