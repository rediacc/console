/**
 * migration-safety, row `failsafe`: a move that breaks off before the cutover leaves the source serving with all its
 * data, and the half-made copy on the target is never switched to.
 * Rows review r3 (migration R2): the serving state is a check with its own legend entry.
 * Round 5 (level 2): the move is the copy being made (dashed purple, `creates-copy`), and the cards are taller so
 * the picture is not a thin strip.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'failed-move',
  w: 400,
  h: 225,
  nodes: [
    // The source: all its blocks, still serving.
    {
      id: 'source',
      kind: 'card',
      x: 16,
      y: 56,
      w: 128,
      h: 112,
      role: 'live',
      children: ['source-data', 'source-data-2', 'serving'],
    },
    { id: 'serving', kind: 'check', x: 112, y: 68, size: 24, role: 'pass' },
    { id: 'source-data', kind: 'row', x: 28, y: 104, count: 4, role: 'live' },
    { id: 'source-data-2', kind: 'row', x: 28, y: 132, count: 4, role: 'live' },
    // The move breaks off.
    { id: 'failed', kind: 'cross', x: 188, y: 100, size: 24, role: 'danger' },
    // The unfinished copy on the target, never switched to.
    {
      id: 'target',
      kind: 'card',
      x: 256,
      y: 56,
      w: 128,
      h: 112,
      role: 'copy',
      line: 'dashed',
      children: ['target-data'],
    },
    { id: 'target-data', kind: 'row', x: 268, y: 104, count: 2, role: 'copy' },
  ],
  edges: [{ id: 'move', from: 'source', to: 'target', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'pass', mark: 'tick', text: 'Source keeps serving with all its data' },
    { role: 'danger', mark: 'cross', text: 'Move fails before the cutover' },
    { role: 'copy', line: 'dashed', text: 'Unfinished copy, never switched to' },
  ],
  timeline: [],
  description:
    'A move breaks off half way: the source keeps all its blocks and keeps serving, and the unfinished copy on the target is never switched to.',
};
