/**
 * immutable-backups, row `restoreWhole`: a restore reads one snapshot out of the store and starts it as a new copy;
 * every saved snapshot, the restored one included, is still in the store afterwards.
 * Rows review r3: the red-X box beside a purple copy was drawn three times (immutable r3, instant r3, rapid r3); this
 * row is re-angled to its own half of the claim (the snapshots stay where they are), with no broken box at all.
 * Rows review r4: "there is no old one to sit beside" and "what are the three small purple boxes?". The "new copy
 * beside the old one" claim is instant-recovery's alone; this row (copy reworded) says the snapshots stay. The copy is
 * one plain card, the restored snapshot is marked in the store where it stays.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'store-survives-restore',
  w: 400,
  h: 225,
  nodes: [
    // The store keeps every snapshot, the restored one included.
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 40,
      w: 152,
      h: 144,
      role: 'neutral',
      children: ['snapshots-a', 'snapshots-b', 'snapshots-c'],
    },
    { id: 'snapshots-a', kind: 'row', x: 40, y: 72, count: 4, role: 'neutral' },
    { id: 'snapshots-b', kind: 'row', x: 40, y: 108, count: 4, role: 'neutral' },
    { id: 'snapshots-c', kind: 'row', x: 40, y: 144, count: 4, role: 'neutral' },
    // The new copy, started.
    { id: 'copy', kind: 'card', x: 232, y: 80, w: 152, h: 64, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'copy', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Every snapshot stays in the store' },
    { role: 'flow', text: 'A restore reads one snapshot out' },
    { role: 'copy', text: 'It starts as a new copy' },
  ],
  timeline: [],
  description:
    'A store full of snapshots; one restore arrow brings a snapshot out as a new, started copy, and every snapshot is still in the store afterwards.',
};
