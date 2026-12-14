/**
 * cloud-outage-protection, row `restore` (the page's mechanism picture): site A has failed; one snapshot from a store
 * outside it is restored on a healthy site as a new copy.
 * Rows review r4 (cloud-outage r1): the failed site's app was still solid teal. Now the whole failed site is red and
 * its app is no longer the live thing.
 * Rows review r5 (cloud-outage r1): the healthy site was grey, and "store, blue arrow, purple copy" in a row repeated
 * failover, rapid-recovery, immutable and instant-recovery. Now the proof is the two sites: the failed site, red, and
 * the healthy site, teal, which holds both the backup store and the app restored from it, so nothing the restore needs
 * sits inside the failure.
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
      y: 24,
      w: 112,
      h: 176,
      role: 'danger',
      children: ['app-a', 'down'],
    },
    { id: 'down', kind: 'cross', x: 60, y: 48, size: 24, role: 'danger' },
    { id: 'app-a', kind: 'card', x: 32, y: 108, w: 80, h: 48, role: 'neutral' },
    // Site B, healthy: the backup store, and the app restored from it.
    {
      id: 'site-b',
      kind: 'region',
      x: 152,
      y: 24,
      w: 232,
      h: 176,
      role: 'live',
      children: ['store', 'app-b'],
    },
    { id: 'store', kind: 'store', x: 168, y: 100, w: 88, h: 64, role: 'neutral' },
    { id: 'app-b', kind: 'card', x: 296, y: 108, w: 72, h: 48, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'app-b', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'danger', text: 'The failed site, its app down' },
    { role: 'live', text: 'A healthy site holding the backup store' },
    { role: 'copy', text: 'Your app restored there from one snapshot' },
  ],
  timeline: [],
  description:
    'Site A has failed and its app is down; a healthy site holds the backup store, and one snapshot from it is restored there as a new copy of the app.',
};
