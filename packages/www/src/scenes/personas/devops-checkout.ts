/**
 * for-devops, row `goBack`: going back is checking out a saved commit as a new copy. A row of saved commits, the last
 * good one and a later broken one; a new copy is checked out from the good one. Source: packages/cli/src/commands/
 * repo-branching.ts (commit, checkout; a commit is an immutable fork that refuses to mount).
 * Rows review r3: four legend lines cut to three; the ring around the good commit is a kit check.
 * Level 2: the history links are `links`, the checkout is `creates-copy` (dashed purple); marks are 20 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'devops-checkout',
  w: 400,
  h: 225,
  nodes: [
    // The history, left to right (each commit links to the next).
    { id: 'commit-1', kind: 'card', x: 40, y: 44, w: 40, h: 40, role: 'neutral' },
    { id: 'commit-2', kind: 'card', x: 112, y: 44, w: 40, h: 40, role: 'neutral' },
    {
      id: 'commit-good',
      kind: 'card',
      x: 184,
      y: 44,
      w: 40,
      h: 40,
      role: 'pass',
      children: ['good'],
    },
    { id: 'good', kind: 'check', x: 196, y: 56, size: 20, role: 'pass' },
    {
      id: 'commit-broken',
      kind: 'card',
      x: 256,
      y: 44,
      w: 40,
      h: 40,
      role: 'danger',
      children: ['broken'],
    },
    { id: 'broken', kind: 'cross', x: 268, y: 56, size: 20, role: 'danger' },
    // The new copy, checked out from the last good commit.
    { id: 'new-copy', kind: 'card', x: 140, y: 144, w: 128, h: 48, role: 'copy' },
  ],
  edges: [
    { id: 'link-1', from: 'commit-1', to: 'commit-2', means: 'links', head: false },
    { id: 'link-2', from: 'commit-2', to: 'commit-good', means: 'links', head: false },
    { id: 'link-3', from: 'commit-good', to: 'commit-broken', means: 'links', head: false },
    { id: 'checkout', from: 'commit-good', to: 'new-copy', means: 'creates-copy', atX: 204 },
  ],
  labels: [],
  legend: [
    { role: 'pass', text: 'The last good commit, kept as saved' },
    { role: 'danger', text: 'A later change broke the copy' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'Checked out as a new copy' },
  ],
  timeline: [],
  description:
    'A row of saved commits linked in order: the last good one carries a check, a later one a cross; a new copy is checked out downward from the good commit.',
};
