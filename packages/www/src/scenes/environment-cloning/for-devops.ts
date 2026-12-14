/**
 * environment-cloning, row `perTask` (also the for-devops page's mechanism picture): one repository and its blocks,
 * a copy per task that shares them and keeps only its own change, and a finished copy deleted.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'for-devops',
  w: 400,
  h: 225,
  nodes: [
    // One repository and the blocks every copy shares.
    { id: 'original', kind: 'card', x: 16, y: 88, w: 112, h: 48, role: 'live' },
    { id: 'blocks', kind: 'row', x: 16, y: 160, count: 4, role: 'live' },
    // A copy per task; the filled block is the copy's own change, the only new space it takes.
    { id: 'task-a', kind: 'card', x: 240, y: 24, w: 144, h: 48, role: 'copy' },
    { id: 'task-a-change', kind: 'block', x: 352, y: 36, role: 'copy', strong: true },
    { id: 'task-b', kind: 'card', x: 240, y: 92, w: 144, h: 48, role: 'copy' },
    { id: 'task-b-change', kind: 'block', x: 352, y: 104, role: 'copy', strong: true },
    // A finished task: its copy is deleted.
    {
      id: 'task-done',
      kind: 'card',
      x: 240,
      y: 160,
      w: 144,
      h: 48,
      role: 'neutral',
      line: 'struck',
    },
  ],
  edges: [
    { id: 'own-blocks', from: 'original', to: 'blocks', role: 'live', head: false, atX: 54 },
    // A fan from the original's right side to each copy (explicit routes: the kit drops a link to a node fully
    // above or below from the top or bottom edge).
    {
      id: 'copy-task-a',
      from: 'original',
      to: 'task-a',
      role: 'copy',
      line: 'dashed',
      points: [
        { x: 128, y: 112 },
        { x: 236, y: 48 },
      ],
    },
    {
      id: 'copy-task-b',
      from: 'original',
      to: 'task-b',
      role: 'copy',
      line: 'dashed',
      points: [
        { x: 128, y: 112 },
        { x: 236, y: 116 },
      ],
    },
    {
      id: 'copy-task-done',
      from: 'original',
      to: 'task-done',
      role: 'neutral',
      line: 'dashed',
      points: [
        { x: 128, y: 112 },
        { x: 236, y: 184 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'One repository, its blocks shared' },
    { role: 'copy', line: 'dashed', text: 'A copy per task, own changes only' },
    { role: 'neutral', line: 'struck', text: 'Finished: the copy is deleted' },
  ],
  timeline: [],
  description:
    'One repository with its blocks below, and a copy for each task branching off it; each copy keeps only its own change, and a finished copy is deleted.',
};
