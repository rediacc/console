/**
 * The video poster's strip of /production-parity (SPSolutionVideo.astro). It draws what the page says and no more:
 * The copy is production itself, running: the same app with the same data.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-production-parity',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'prod',
      kind: 'window',
      x: 16,
      y: 16,
      w: 144,
      h: 80,
      role: 'live',
      children: ['p-1', 'p-2', 'p-3'],
    },
    {
      id: 'p-1',
      kind: 'block',
      x: 48,
      y: 52,
      role: 'live',
    },
    {
      id: 'p-2',
      kind: 'block',
      x: 76,
      y: 52,
      role: 'live',
    },
    {
      id: 'p-3',
      kind: 'block',
      x: 104,
      y: 52,
      role: 'live',
    },
    {
      id: 'copy',
      kind: 'window',
      x: 240,
      y: 16,
      w: 144,
      h: 80,
      role: 'copy',
      children: ['c-1', 'c-2', 'c-3'],
    },
    {
      id: 'c-1',
      kind: 'block',
      x: 272,
      y: 52,
      role: 'copy',
    },
    {
      id: 'c-2',
      kind: 'block',
      x: 300,
      y: 52,
      role: 'copy',
    },
    {
      id: 'c-3',
      kind: 'block',
      x: 328,
      y: 52,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'same',
      from: 'prod',
      to: 'copy',
      means: 'creates-copy',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The copy is production itself, running: the same app with the same data.',
};
