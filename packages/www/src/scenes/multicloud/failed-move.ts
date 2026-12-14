/**
 * migration-safety, row `failsafe`: a move that breaks off before the cutover leaves the source serving with all its
 * data, and the half-made copy on the target is never switched to.
 * Rows review r3 (migration R2): the serving state is a check with its own legend entry.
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
      y: 64,
      w: 128,
      h: 80,
      role: 'live',
      children: ['source-data', 'serving'],
    },
    { id: 'source-data', kind: 'row', x: 28, y: 108, count: 4, role: 'live' },
    { id: 'serving', kind: 'check', x: 116, y: 72, size: 20, role: 'pass' },
    // The move breaks off.
    { id: 'failed', kind: 'cross', x: 188, y: 92, size: 24, role: 'danger' },
    // The unfinished copy on the target, never switched to.
    {
      id: 'target',
      kind: 'card',
      x: 256,
      y: 64,
      w: 128,
      h: 80,
      role: 'copy',
      line: 'dashed',
      children: ['target-data'],
    },
    { id: 'target-data', kind: 'row', x: 268, y: 108, count: 2, role: 'copy' },
  ],
  edges: [{ id: 'move', from: 'source', to: 'target', role: 'neutral' }],
  labels: [],
  legend: [
    { role: 'pass', text: 'Source keeps serving with all its data' },
    { role: 'danger', text: 'Move fails before the cutover' },
    { role: 'copy', line: 'dashed', text: 'Unfinished copy, never switched to' },
  ],
  timeline: [],
  description:
    'A move breaks off half way: the source keeps all its blocks and keeps serving, and the unfinished copy on the target is never switched to.',
};
