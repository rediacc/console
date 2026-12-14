/**
 * cloud-outage-protection, row `offsite`: a backup uploads only the changed 4 MiB pieces of the disk to a store on
 * another site. Source of the figure: agent/plans/PLAN-backup-program.md live records (only changed 4 MiB cells are
 * hashed and uploaded); the row body names it.
 * Rows review r3 (cloud-outage R2): the picture now draws the row's claim, the changed pieces, not a lost site.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'changed-cells-offsite',
  w: 400,
  h: 225,
  nodes: [
    // The disk: most cells unchanged, two changed.
    {
      id: 'disk',
      kind: 'card',
      x: 16,
      y: 48,
      w: 128,
      h: 116,
      role: 'live',
      children: ['cells-1', 'cell-2a', 'changed-1', 'cell-2c', 'changed-2', 'cells-3'],
    },
    { id: 'cells-1', kind: 'row', x: 28, y: 68, count: 4, role: 'live' },
    { id: 'cell-2a', kind: 'block', x: 28, y: 96, role: 'live' },
    { id: 'changed-1', kind: 'block', x: 56, y: 96, role: 'flow', strong: true },
    { id: 'cell-2c', kind: 'block', x: 84, y: 96, role: 'live' },
    { id: 'changed-2', kind: 'block', x: 112, y: 96, role: 'flow', strong: true },
    { id: 'cells-3', kind: 'row', x: 28, y: 124, count: 4, role: 'live' },
    // Only those two travel.
    { id: 'sent-1', kind: 'block', x: 184, y: 96, role: 'flow', strong: true },
    { id: 'sent-2', kind: 'block', x: 212, y: 96, role: 'flow', strong: true },
    // The store, on another site.
    {
      id: 'site-b',
      kind: 'region',
      x: 272,
      y: 40,
      w: 112,
      h: 132,
      role: 'neutral',
      children: ['store'],
    },
    { id: 'store', kind: 'store', x: 284, y: 76, w: 88, h: 60, role: 'neutral' },
  ],
  edges: [
    { id: 'out', from: 'disk', to: 'sent-1', role: 'flow', head: false },
    { id: 'in', from: 'sent-2', to: 'store', role: 'flow' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'The disk, never uploaded whole' },
    { role: 'flow', text: 'Only the changed 4 MiB pieces travel' },
    { role: 'neutral', text: 'The backup store, on another site' },
  ],
  timeline: [],
  description:
    'A disk of many cells, two of them changed; only those two travel to a backup store on another site.',
  figures: ['4 MiB'],
};
