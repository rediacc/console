/**
 * kubernetes-cluster-mobility, row `move` (the page's mechanism picture): each node and each volume is an image
 * file, and the set moves as one to the target cluster, where it runs.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const NODE_Y = [48, 100, 152];

export const scene: Scene = {
  id: 'kubernetes-cluster-mobility',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'source',
      kind: 'region',
      x: 16,
      y: 24,
      w: 144,
      h: 176,
      role: 'neutral',
      children: NODE_Y.flatMap((_, i) => [`src-node-${i}`, `src-vol-${i}`]),
    },
    ...NODE_Y.flatMap((y, i) => [
      { id: `src-node-${i}`, kind: 'card' as const, x: 32, y, w: 72, h: 40, role: 'live' as const },
      { id: `src-vol-${i}`, kind: 'block' as const, x: 120, y: y + 12, role: 'live' as const },
    ]),
    {
      id: 'target',
      kind: 'region',
      x: 240,
      y: 24,
      w: 144,
      h: 176,
      role: 'neutral',
      children: [...NODE_Y.flatMap((_, i) => [`dst-node-${i}`, `dst-vol-${i}`]), 'running'],
    },
    ...NODE_Y.flatMap((y, i) => [
      {
        id: `dst-node-${i}`,
        kind: 'card' as const,
        x: 256,
        y,
        w: 72,
        h: 40,
        role: 'live' as const,
      },
      { id: `dst-vol-${i}`, kind: 'block' as const, x: 344, y: y + 12, role: 'live' as const },
    ]),
    { id: 'running', kind: 'check', x: 352, y: 32, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'move', from: 'source', to: 'target', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Nodes and volumes, each an image file' },
    { role: 'flow', text: 'Moved together as one set' },
    { role: 'pass', text: 'Running on the target cluster' },
  ],
  timeline: [],
  description:
    'A cluster of three nodes, each with its volume, moves as one set to a second cluster, where the same nodes and volumes run.',
};
