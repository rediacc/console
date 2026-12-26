/**
 * The video poster's strip of /for-ceos (SPSolutionVideo.astro). It draws what the page says and no more:
 * After an attack the business goes back to the last clean backup, restored as a new copy and checked.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-for-ceos',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'shop',
      kind: 'window',
      x: 16,
      y: 16,
      w: 112,
      h: 80,
      role: 'danger',
      children: ['hit'],
    },
    {
      id: 'hit',
      kind: 'cross',
      x: 52,
      y: 44,
      size: 40,
      role: 'danger',
    },
    {
      id: 'wait',
      kind: 'clock',
      x: 176,
      y: 32,
      size: 48,
      role: 'warn',
    },
    {
      id: 'back',
      kind: 'window',
      x: 272,
      y: 16,
      w: 112,
      h: 80,
      role: 'copy',
      children: ['sells'],
    },
    {
      id: 'sells',
      kind: 'check',
      x: 308,
      y: 44,
      size: 40,
      role: 'pass',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'wait',
      to: 'back',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'After an attack the business goes back to the last clean backup, restored as a new copy and checked.',
};
