/**
 * failover-testing, row `drill` (the page's mechanism picture): the newest snapshot is restored on a standby machine
 * as a separate drill copy while production keeps serving on its own machine.
 * Rows review r3: four legend items cut to three; the health checks are the `checks` row's picture.
 * Rows review r4: the store's small amber lock had no legend entry; the store draws none now. The restore is a
 * `restores` edge.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'failover-testing',
  w: 400,
  h: 225,
  nodes: [
    // Production, serving on its own machine.
    {
      id: 'production-machine',
      kind: 'region',
      x: 16,
      y: 24,
      w: 160,
      h: 88,
      role: 'neutral',
      children: ['production'],
    },
    { id: 'production', kind: 'card', x: 32, y: 44, w: 128, h: 48, role: 'live' },
    // The newest snapshot in the store.
    { id: 'store', kind: 'store', x: 16, y: 144, w: 160, h: 56, role: 'neutral' },
    // The standby machine and the drill copy on it.
    {
      id: 'standby',
      kind: 'region',
      x: 224,
      y: 24,
      w: 160,
      h: 176,
      role: 'neutral',
      children: ['drill'],
    },
    { id: 'drill', kind: 'card', x: 240, y: 144, w: 128, h: 48, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'drill', means: 'restores', side: 'right' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Production keeps serving the whole time' },
    { role: 'neutral', text: 'The newest snapshot, in the store' },
    { role: 'copy', text: 'Restored on the standby as a drill copy' },
  ],
  timeline: [],
  description:
    'Production keeps serving on its own machine while the newest snapshot from the store is restored on a standby machine as a drill copy.',
};
