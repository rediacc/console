/**
 * immutable-backups, row `restoreWhole`: a restore takes one snapshot out of the store as a new, started copy with its
 * containers, data and settings, and every saved snapshot is still in the store afterwards.
 * Rows review r3: the red-X box beside a purple copy was drawn three times (immutable r3, instant r3, rapid r3); this
 * row is re-angled to its own half of the claim (the snapshots stay where they are), with no broken box at all.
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
      lock: 'closed',
      children: ['snapshots-a', 'snapshots-b', 'snapshots-c'],
    },
    { id: 'snapshots-a', kind: 'row', x: 52, y: 72, count: 4, role: 'neutral' },
    { id: 'snapshots-b', kind: 'row', x: 52, y: 108, count: 4, role: 'neutral' },
    { id: 'snapshots-c', kind: 'row', x: 52, y: 144, count: 4, role: 'neutral' },
    // The new copy: containers, data and settings together, started.
    {
      id: 'copy',
      kind: 'card',
      x: 232,
      y: 64,
      w: 152,
      h: 96,
      role: 'copy',
      children: ['containers', 'data', 'settings', 'started'],
    },
    { id: 'containers', kind: 'block', x: 252, y: 88, role: 'copy', strong: true },
    { id: 'data', kind: 'block', x: 284, y: 88, role: 'copy', strong: true },
    { id: 'settings', kind: 'block', x: 316, y: 88, role: 'copy', strong: true },
    { id: 'started', kind: 'check', x: 252, y: 124, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'restore', from: 'store', to: 'copy', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Every snapshot stays in the store' },
    { role: 'flow', text: 'Restored: containers, data and settings' },
    { role: 'pass', text: 'The new copy is started' },
  ],
  timeline: [],
  description:
    'A locked store full of snapshots; one restore arrow brings a new copy out with its containers, data and settings, started, and every snapshot is still in the store.',
};
