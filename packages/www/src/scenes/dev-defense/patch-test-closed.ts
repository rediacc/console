/**
 * vulnerability-management, row `copy`: on a copy, the hole is found, the fix is applied and tested, and the copy
 * then passes: the hole closed and the other checks still passing. Rows review r4 (level 2): the fix is a running
 * step (a blue bar between the two states of the copy), not an arrow, and the cards fill the height.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'patch-test-closed',
  w: 400,
  h: 225,
  nodes: [
    { id: 'before', kind: 'card', x: 16, y: 64, w: 128, h: 96, role: 'copy', children: ['hole'] },
    { id: 'hole', kind: 'cross', x: 68, y: 100, size: 24, role: 'danger' },
    // The fix applied, then tested: a running step.
    { id: 'fix', kind: 'bar', x: 160, y: 104, w: 64, h: 20, role: 'flow' },
    {
      id: 'after',
      kind: 'card',
      x: 240,
      y: 64,
      w: 144,
      h: 96,
      role: 'copy',
      children: ['closed', 'other-a', 'other-b'],
    },
    { id: 'closed', kind: 'check', x: 256, y: 100, size: 24, role: 'pass' },
    { id: 'other-a', kind: 'check', x: 300, y: 100, size: 24, role: 'pass' },
    { id: 'other-b', kind: 'check', x: 344, y: 100, size: 24, role: 'pass' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'The hole, found on the copy' },
    { role: 'flow', text: 'The fix applied, then tested' },
    { role: 'pass', mark: 'tick', text: 'Hole closed, other checks still pass' },
  ],
  timeline: [],
  description:
    'A copy with a hole marked, a bar for the fix being applied and tested, and the same copy with three passing checks.',
};
