/**
 * migration-safety, row `status`: before a move, one command shows the repository's machine and its size. The 2 GB
 * is the repository of the recorded move (packages/www/public/assets/tutorials/tutorial-live-migration.cast), named
 * in the row body as an example.
 * Rows review r4 (migration-safety r3): an unlabelled blue bracket, no machine and no size. Now the command reads
 * the machine (a machine glyph) and the size is a bar under it, its figure in the legend and the row body; the move
 * to the target, still to be made, comes after.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'move-status-first',
  w: 400,
  h: 225,
  nodes: [
    { id: 'command', kind: 'window', x: 16, y: 56, w: 96, h: 64, role: 'neutral' },
    // The machine the repository runs on, and its size.
    { id: 'machine', kind: 'machine', x: 152, y: 56, w: 96, h: 64, role: 'live' },
    { id: 'size', kind: 'bar', x: 152, y: 148, w: 96, h: 20, role: 'live' },
    // The move, after the look: the copy on the target is still to be made.
    { id: 'target', kind: 'card', x: 288, y: 56, w: 96, h: 64, role: 'copy', line: 'dashed' },
  ],
  edges: [
    { id: 'read', from: 'command', to: 'machine', means: 'links' },
    { id: 'move', from: 'machine', to: 'target', means: 'creates-copy' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'One command reads it first' },
    { role: 'live', text: 'Its machine, and its size: 2 GB' },
    { role: 'copy', line: 'dashed', text: 'The move comes after' },
  ],
  timeline: [],
  description:
    "One command reads a repository's machine and its size, a bar under the machine, before the move to a target that is still to be made.",
  figures: [{ text: '2 GB', drawn: 'size' }],
};
