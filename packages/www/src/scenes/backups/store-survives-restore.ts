/**
 * immutable-backups, row `restoreWhole`: a restore reads one snapshot out of the store and starts it as a new copy;
 * every saved snapshot, the restored one included, is still in the store afterwards.
 * Rows review r3: the red-X box beside a purple copy was drawn three times (immutable r3, instant r3, rapid r3); this
 * row is re-angled to its own half of the claim (the snapshots stay where they are), with no broken box at all.
 * Rows review r4: the "new copy beside the old one" claim is instant-recovery's alone; this row says the snapshots
 * stay.
 * Rows review r5: "store-unchanged unproven", and "store -> blue -> purple" drawn five times. The store is drawn twice,
 * before and after the restore, with the same twelve snapshots; a check under the later one says every snapshot is
 * still there. The restore leaves the earlier store down to the copy.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// The same store, before (left) and after (right) the restore: the same three rows of four snapshots.
const store = (id: string, x: number): NodeSpec[] => [
  {
    id,
    kind: 'store',
    x,
    y: 24,
    w: 128,
    h: 112,
    role: 'neutral',
    children: [0, 1, 2].map((r) => `${id}-row-${r}`),
  },
  ...[0, 1, 2].map(
    (r): NodeSpec => ({
      id: `${id}-row-${r}`,
      kind: 'row',
      x: x + 12,
      y: 48 + r * 28,
      count: 4,
      role: 'neutral',
    })
  ),
];

export const scene: Scene = {
  id: 'store-survives-restore',
  w: 400,
  h: 225,
  nodes: [
    ...store('before', 16),
    ...store('after', 256),
    // Every snapshot still there afterwards.
    { id: 'all-there', kind: 'check', x: 308, y: 160, size: 24, role: 'pass' },
    // The new copy, started from one snapshot.
    { id: 'copy', kind: 'card', x: 16, y: 160, w: 128, h: 48, role: 'copy' },
  ],
  edges: [
    { id: 'later', from: 'before', to: 'after', means: 'links' },
    { id: 'restore', from: 'before', to: 'copy', means: 'restores' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'A restore reads one snapshot out' },
    { role: 'copy', text: 'It starts as a new copy' },
    { role: 'pass', mark: 'tick', text: 'Afterwards: every snapshot still in the store' },
  ],
  timeline: [],
  description:
    'The same store drawn before and after a restore, each holding the same twelve snapshots; the restore brings one snapshot out as a new, started copy, and the store afterwards is checked: every snapshot is still there.',
};
