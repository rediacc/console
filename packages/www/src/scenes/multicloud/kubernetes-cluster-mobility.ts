/**
 * kubernetes-cluster-mobility, row `move` (the page's mechanism picture): each node and each volume is a disk image
 * file, and the set moves as one to the target cluster, where it runs.
 * Rows review r4 (kubernetes r1): nothing read as "one set" of images (six loose cards and blocks). Now the images
 * sit in one set (a card: node images above, volume images below) and that one set moves to the target cluster.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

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
      children: ['src-set', 'src-nodes', 'src-volumes'],
    },
    {
      id: 'src-set',
      kind: 'card',
      x: 32,
      y: 64,
      w: 112,
      h: 96,
      role: 'live',
      children: ['src-nodes', 'src-volumes'],
    },
    { id: 'src-nodes', kind: 'row', x: 52, y: 84, count: 3, role: 'live' },
    { id: 'src-volumes', kind: 'row', x: 52, y: 120, count: 3, role: 'live' },
    {
      id: 'target',
      kind: 'region',
      x: 240,
      y: 24,
      w: 144,
      h: 176,
      role: 'neutral',
      children: ['dst-set', 'dst-nodes', 'dst-volumes', 'running'],
    },
    {
      id: 'dst-set',
      kind: 'card',
      x: 256,
      y: 64,
      w: 112,
      h: 96,
      role: 'live',
      children: ['dst-nodes', 'dst-volumes'],
    },
    { id: 'dst-nodes', kind: 'row', x: 276, y: 84, count: 3, role: 'live' },
    { id: 'dst-volumes', kind: 'row', x: 276, y: 120, count: 3, role: 'live' },
    { id: 'running', kind: 'check', x: 352, y: 32, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'move', from: 'src-set', to: 'dst-set', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Node and volume images, one set' },
    { role: 'flow', text: 'The set moves as one' },
    { role: 'pass', text: 'Running on the target cluster' },
  ],
  timeline: [],
  description:
    "A cluster's node images and volume images sit in one set, which moves as one to a second cluster, where it runs.",
};
