/**
 * The video poster's strip of /public-sector (SPSolutionVideo.astro). It draws what the page says and no more:
 * Inside a closed network, the records survive a dead server: they come back on another one.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-public-sector',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'network',
      kind: 'region',
      x: 16,
      y: 16,
      w: 368,
      h: 80,
      role: 'neutral',
      children: ['dead', 'gone', 'store', 'next'],
    },
    {
      id: 'dead',
      kind: 'machine',
      x: 32,
      y: 28,
      w: 88,
      h: 56,
      role: 'danger',
      children: ['gone'],
    },
    {
      id: 'gone',
      kind: 'cross',
      x: 60,
      y: 40,
      size: 32,
      role: 'danger',
    },
    {
      id: 'store',
      kind: 'store',
      x: 164,
      y: 28,
      w: 72,
      h: 56,
      role: 'neutral',
    },
    {
      id: 'next',
      kind: 'machine',
      x: 280,
      y: 28,
      w: 88,
      h: 56,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'next',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'Inside a closed network, the records survive a dead server: they come back on another one.',
};
