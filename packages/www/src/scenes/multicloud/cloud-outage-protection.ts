/**
 * cloud-outage-protection, row `restore` (the page's mechanism picture): site A has failed; one snapshot from a store
 * outside it is restored on a healthy site as a new copy.
 * Rows review r4 (cloud-outage r1): the failed site's app was still solid teal, the red X its only sign of failure
 * (tiny on a phone), and the picture repeated failover-testing r1 (production serving beside a drill). Now the whole
 * failed site is red and its app is no longer the live thing; the three places sit in a row, failed site, outside
 * store, healthy site, so the picture is the outage, not the drill.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cloud-outage-protection',
  w: 400,
  h: 225,
  nodes: [
    // Site A, failed: its app is down.
    {
      id: 'site-a',
      kind: 'region',
      x: 16,
      y: 40,
      w: 112,
      h: 144,
      role: 'danger',
      children: ['app-a', 'down'],
    },
    { id: 'app-a', kind: 'card', x: 32, y: 100, w: 80, h: 48, role: 'neutral' },
    { id: 'down', kind: 'cross', x: 60, y: 60, size: 24, role: 'danger' },
    // The store, outside the failed site.
    { id: 'store', kind: 'store', x: 152, y: 92, w: 96, h: 56, role: 'neutral' },
    // Site B, healthy: the restored copy.
    {
      id: 'site-b',
      kind: 'region',
      x: 272,
      y: 40,
      w: 112,
      h: 144,
      role: 'neutral',
      children: ['app-b'],
    },
    { id: 'app-b', kind: 'card', x: 288, y: 96, w: 80, h: 48, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'app-b', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'danger', text: 'The failed site, its app down' },
    { role: 'flow', text: 'One snapshot restored from an outside store' },
    { role: 'copy', text: 'A new copy on a healthy site' },
  ],
  timeline: [],
  description:
    'Site A has failed and its app is down; from a store outside it one snapshot is restored on a healthy site as a new copy.',
};
