/**
 * production-parity, row `data` and the page's mechanism picture: the copy holds production's real data, so a bug
 * that needs that data shows up on the copy too.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'production-parity',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'production',
      kind: 'card',
      x: 16,
      y: 80,
      w: 152,
      h: 60,
      role: 'live',
      children: ['production-data', 'production-bug'],
    },
    { id: 'production-data', kind: 'row', x: 36, y: 100, count: 3, role: 'live' },
    { id: 'production-bug', kind: 'cross', x: 128, y: 100, role: 'danger' },
    {
      id: 'copy',
      kind: 'card',
      x: 232,
      y: 80,
      w: 152,
      h: 60,
      role: 'copy',
      children: ['copy-data', 'copy-bug'],
    },
    { id: 'copy-data', kind: 'row', x: 252, y: 100, count: 3, role: 'copy' },
    { id: 'copy-bug', kind: 'cross', x: 344, y: 100, role: 'danger' },
  ],
  edges: [{ id: 'fork', from: 'production', to: 'copy', role: 'copy' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Production and its real data' },
    { role: 'copy', text: 'A copy with the same data' },
    { role: 'danger', text: 'The same bug, reproduced on the copy' },
  ],
  timeline: [],
  description:
    'Production and its copy side by side with the same data blocks, and the same bug marked in both.',
};
