/**
 * immutable-backups, row `changedCells`: the machine's data is cut into 4 MiB pieces; a backup uploads only the few
 * that changed, encrypted, and the earlier backups in the store already hold the rest. Source of the figure: the row
 * copy and the page's mechanism note (4 MiB cells).
 * Rows review r3 (and the sonnet read): the "16 pieces, 3 changed" story was two unreadable stacks. Now one grid of
 * pieces with three marked, three pieces travelling, and the store's earlier backup as one block of grey.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const CHANGED = new Set(['0-2', '2-0', '3-3']);
const pieces: NodeSpec[] = [];
for (let r = 0; r < 4; r++)
  for (let c = 0; c < 4; c++)
    pieces.push({
      id: `piece-${r}-${c}`,
      kind: 'block',
      x: 32 + c * 28,
      y: 52 + r * 28,
      role: CHANGED.has(`${r}-${c}`) ? 'flow' : 'live',
      strong: CHANGED.has(`${r}-${c}`),
    });

export const scene: Scene = {
  id: 'backup-runs-incremental',
  w: 400,
  h: 225,
  nodes: [
    // The machine's data: sixteen pieces, three of them changed.
    {
      id: 'machine',
      kind: 'card',
      x: 16,
      y: 36,
      w: 136,
      h: 136,
      role: 'live',
      children: pieces.map((p) => p.id),
    },
    ...pieces,
    // The store: the earlier backup already holds everything; the new backup is the three changed pieces.
    {
      id: 'store',
      kind: 'store',
      x: 240,
      y: 36,
      w: 144,
      h: 136,
      role: 'neutral',
      lock: 'closed',
      children: ['earlier', 'new'],
    },
    { id: 'earlier', kind: 'card', x: 280, y: 64, w: 88, h: 48, role: 'neutral' },
    { id: 'new', kind: 'row', x: 284, y: 128, count: 3, role: 'flow' },
  ],
  edges: [{ id: 'upload', from: 'machine', to: 'store', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Your data, in 4 MiB pieces' },
    { role: 'flow', text: 'Only the changed pieces upload' },
    { role: 'neutral', text: 'Earlier backups already hold the rest' },
  ],
  timeline: [],
  description:
    'Sixteen pieces of data on the machine, three of them changed; only those three travel to the locked store, where an earlier backup already holds the rest.',
  figures: ['4 MiB'],
};
