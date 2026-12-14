/**
 * migration-safety, row `status`: before a move, one command reads the repository's machine and its size.
 * Rows review r3 (migration R3): the size is drawn, a measure across the repository's blocks; the machine is a
 * machine glyph, not a pin.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'move-status-first',
  w: 400,
  h: 225,
  nodes: [
    { id: 'machine', kind: 'machine', x: 16, y: 80, w: 96, h: 64, role: 'live' },
    { id: 'repo', kind: 'card', x: 144, y: 84, w: 128, h: 56, role: 'live', children: ['blocks'] },
    { id: 'blocks', kind: 'row', x: 156, y: 100, count: 4, role: 'live' },
    // How big: a measure the length of its blocks.
    { id: 'size', kind: 'axis', x: 156, y: 152, w: 104, ticks: [156, 260], role: 'flow' },
    // The move, after the look.
    { id: 'target', kind: 'card', x: 304, y: 84, w: 80, h: 56, role: 'neutral', line: 'dashed' },
  ],
  edges: [
    { id: 'where', from: 'machine', to: 'repo', role: 'flow', head: false },
    { id: 'move', from: 'repo', to: 'target', role: 'neutral', line: 'dashed' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'The repository on its machine' },
    { role: 'flow', text: 'Read first: its machine and its size' },
    { role: 'neutral', line: 'dashed', text: 'The move comes after' },
  ],
  timeline: [],
  description:
    'A repository on its machine, with the link to its machine and a measure across its blocks read first; the move to a target comes after.',
};
