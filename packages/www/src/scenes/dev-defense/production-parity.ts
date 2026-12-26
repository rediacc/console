/**
 * production-parity, row `data` and the page's mechanism picture: the copy holds production's real data, so a bug
 * that needs that data shows up on the copy too. Rows review r4 (level 2): the fork is the kit's creates-copy
 * (dashed), the bug marks are 24 units, and the cards fill the height.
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
      y: 64,
      w: 152,
      h: 96,
      role: 'live',
      children: ['production-data', 'production-bug'],
    },
    { id: 'production-data', kind: 'row', x: 32, y: 100, count: 3, role: 'live' },
    { id: 'production-bug', kind: 'cross', x: 124, y: 100, size: 24, role: 'danger' },
    {
      id: 'copy',
      kind: 'card',
      x: 232,
      y: 64,
      w: 152,
      h: 96,
      role: 'copy',
      children: ['copy-data', 'copy-bug'],
    },
    { id: 'copy-data', kind: 'row', x: 248, y: 100, count: 3, role: 'copy' },
    { id: 'copy-bug', kind: 'cross', x: 340, y: 100, size: 24, role: 'danger' },
  ],
  edges: [{ id: 'fork', from: 'production', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Production and its real data' },
    { role: 'copy', text: 'A copy with the same data' },
    { role: 'danger', mark: 'cross', text: 'The same bug, reproduced on the copy' },
  ],
  timeline: [],
  description:
    'Production and its copy side by side with the same data blocks, and the same bug marked in both.',
};
