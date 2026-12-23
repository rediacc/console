/**
 * The video poster's strip of /vendor-lock-in (SPSolutionVideo.astro). It draws what the page says and no more:
 * A running app moves to another provider.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-vendor-lock-in',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'old',
      kind: 'cloud',
      x: 16,
      y: 16,
      w: 136,
      h: 80,
      role: 'neutral',
      children: ['left'],
    },
    {
      id: 'left',
      kind: 'card',
      x: 52,
      y: 48,
      w: 64,
      h: 32,
      role: 'neutral',
      state: 'removed',
    },
    {
      id: 'new',
      kind: 'cloud',
      x: 248,
      y: 16,
      w: 136,
      h: 80,
      role: 'neutral',
      children: ['app'],
    },
    {
      id: 'app',
      kind: 'card',
      x: 284,
      y: 48,
      w: 64,
      h: 32,
      role: 'live',
    },
  ],
  edges: [
    {
      id: 'move',
      from: 'left',
      to: 'app',
      means: 'moves-data',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A running app moves to another provider.',
};
