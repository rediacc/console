/**
 * rapid-recovery, row `deleteWaits`: backup data is written create-only, so a machine's own grant can add a backup
 * but not delete or overwrite one; a hacked machine cannot destroy its backups.
 * Rows review r3 (sonnet read): "key, plus, red marks" read as decoration. Now one hacked machine with two arrows:
 * the add reaches the store, the delete or overwrite is refused.
 * Rows review r4: "refused is a bare minus with no denial mark". The delete is a `denied` edge: it stops short of
 * the store with the kit's stop mark; no empty slot.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'create-only',
  w: 400,
  h: 225,
  nodes: [
    // The hacked machine, with only its own grant.
    { id: 'machine', kind: 'machine', x: 16, y: 72, w: 96, h: 64, role: 'danger' },
    // The store: the backups it holds stay; the one new backup is added.
    {
      id: 'store',
      kind: 'store',
      x: 256,
      y: 24,
      w: 128,
      h: 176,
      role: 'neutral',
      children: ['kept-a', 'kept-b', 'kept-c', 'added'],
    },
    { id: 'kept-a', kind: 'row', x: 280, y: 52, count: 3, role: 'neutral' },
    { id: 'kept-b', kind: 'row', x: 280, y: 84, count: 3, role: 'neutral' },
    { id: 'kept-c', kind: 'row', x: 280, y: 116, count: 3, role: 'neutral' },
    { id: 'added', kind: 'block', x: 280, y: 156, role: 'flow', strong: true },
  ],
  edges: [
    {
      id: 'delete',
      from: 'machine',
      to: 'store',
      means: 'denied',
      points: [
        { x: 112, y: 88 },
        { x: 240, y: 88 },
      ],
    },
    {
      id: 'add',
      from: 'machine',
      to: 'added',
      means: 'moves-data',
      points: [
        { x: 112, y: 120 },
        { x: 224, y: 120 },
        { x: 224, y: 166 },
        { x: 276, y: 166 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'stop', text: 'A hacked machine: delete or overwrite refused' },
    { role: 'flow', text: 'It can only add a new backup' },
    { role: 'neutral', text: 'Stored backups stay as they are' },
  ],
  timeline: [],
  description:
    'A hacked machine sends two requests: a delete or overwrite stops short of the store, refused, while a new backup is added to the store, whose earlier backups stay as they are.',
};
