/**
 * production-parity, row `running`: a status command lists the containers production runs now, and the copy starts
 * from the same ones. Rows review r3: live production is drawn teal and solid (it was a grey dashed frame).
 * Rows review r4 (level 2): the listing is a plain relation (links) and the copy the kit's creates-copy (dashed).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'live-containers',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'production',
      kind: 'card',
      x: 16,
      y: 76,
      w: 144,
      h: 60,
      role: 'live',
      children: ['running'],
    },
    { id: 'running', kind: 'row', x: 36, y: 96, count: 3, role: 'live' },
    { id: 'status', kind: 'window', x: 288, y: 24, w: 96, h: 64, role: 'neutral' },
    { id: 'copy', kind: 'card', x: 232, y: 136, w: 152, h: 60, role: 'copy', children: ['same'] },
    { id: 'same', kind: 'row', x: 252, y: 156, count: 3, role: 'copy' },
  ],
  edges: [
    { id: 'list', from: 'production', to: 'status', means: 'links', side: 'right' },
    { id: 'fork', from: 'production', to: 'copy', means: 'creates-copy', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Containers production runs now' },
    { role: 'neutral', text: 'A status command lists them' },
    { role: 'copy', line: 'dashed', text: 'The copy starts from the same ones' },
  ],
  timeline: [],
  description:
    'Production with its running containers; a status command window lists them, and a copy starts with the same containers.',
};
