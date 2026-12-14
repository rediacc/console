/**
 * cloud-outage-protection, row `restore` (the page's mechanism picture): site A is down; one snapshot from a store
 * outside it is restored on a healthy site as a new copy.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cloud-outage-protection',
  w: 400,
  h: 225,
  nodes: [
    // Site A, down.
    {
      id: 'site-a',
      kind: 'region',
      x: 16,
      y: 24,
      w: 128,
      h: 88,
      role: 'neutral',
      children: ['app-a', 'down'],
    },
    { id: 'app-a', kind: 'card', x: 32, y: 56, w: 80, h: 40, role: 'live' },
    { id: 'down', kind: 'cross', x: 116, y: 32, size: 20, role: 'danger' },
    // The store outside both sites.
    { id: 'store', kind: 'store', x: 128, y: 144, w: 144, h: 56, role: 'neutral' },
    // Site B: the restored copy.
    {
      id: 'site-b',
      kind: 'region',
      x: 256,
      y: 24,
      w: 128,
      h: 88,
      role: 'neutral',
      children: ['app-b'],
    },
    { id: 'app-b', kind: 'card', x: 288, y: 56, w: 80, h: 40, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'app-b', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'danger', text: 'Site A down' },
    { role: 'flow', text: 'A snapshot restored from an outside store' },
    { role: 'copy', text: 'A new copy started on site B' },
  ],
  timeline: [],
  description:
    'Site A is marked down; from a store outside both sites one snapshot is restored on site B as a new copy.',
};
