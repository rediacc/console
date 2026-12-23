/**
 * The video poster's strip of /instant-recovery (SPSolutionVideo.astro). It draws what the page says and no more:
 * The whole app comes back from the latest backup as a new copy, not just its files.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-instant-recovery',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 20,
      w: 104,
      h: 72,
      role: 'neutral',
    },
    {
      id: 'setup',
      kind: 'region',
      x: 176,
      y: 16,
      w: 208,
      h: 80,
      role: 'copy',
      children: ['app', 'data', 'settings'],
    },
    {
      id: 'app',
      kind: 'window',
      x: 188,
      y: 28,
      w: 72,
      h: 56,
      role: 'copy',
    },
    {
      id: 'data',
      kind: 'card',
      x: 272,
      y: 28,
      w: 96,
      h: 24,
      role: 'copy',
    },
    {
      id: 'settings',
      kind: 'card',
      x: 272,
      y: 60,
      w: 96,
      h: 24,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'setup',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The whole app comes back from the latest backup as a new copy, not just its files.',
};
