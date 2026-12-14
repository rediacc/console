/**
 * vulnerability-management, row `copy`: on a copy, the hole is found, the fix is applied and tested, and the copy
 * then passes: the hole closed and the other checks still passing.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'patch-test-closed',
  w: 400,
  h: 225,
  nodes: [
    { id: 'before', kind: 'card', x: 16, y: 72, w: 128, h: 84, role: 'copy', children: ['hole'] },
    { id: 'hole', kind: 'cross', x: 72, y: 104, size: 20, role: 'danger' },
    {
      id: 'after',
      kind: 'card',
      x: 240,
      y: 72,
      w: 144,
      h: 84,
      role: 'copy',
      children: ['closed', 'other-a', 'other-b'],
    },
    { id: 'closed', kind: 'check', x: 260, y: 104, size: 20, role: 'pass' },
    { id: 'other-a', kind: 'check', x: 300, y: 104, size: 20, role: 'pass' },
    { id: 'other-b', kind: 'check', x: 340, y: 104, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'fix', from: 'before', to: 'after', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'danger', text: 'The hole, found on the copy' },
    { role: 'flow', text: 'The fix applied, then tested' },
    { role: 'pass', text: 'Hole closed, other checks still pass' },
  ],
  timeline: [],
  description:
    'A copy with a hole marked, an arrow for the fix applied and tested, and the same copy with three passing checks.',
};
