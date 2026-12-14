/**
 * rapid-recovery, row `lastClean` (the page's mechanism picture): snapshots on one time line, the attack among them;
 * the snapshots after the attack may hold the attacker's changes, so the restore picks the last one before it and
 * brings it back as a new copy.
 * Rows review r3: four legend items cut to three; the attacked copy is rapid r3's, not drawn here.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// Snapshots every 44 units along the line; the attack falls between the fifth and the sixth.
const before: NodeSpec[] = [16, 60, 104, 148].map((x, i) => ({
  id: `snapshot-${i}`,
  kind: 'block',
  x,
  y: 36,
  role: 'neutral',
}));
const after: NodeSpec[] = [280, 324].map((x, i) => ({
  id: `hit-${i}`,
  kind: 'block',
  x,
  y: 36,
  role: 'danger',
}));

export const scene: Scene = {
  id: 'rapid-recovery',
  w: 400,
  h: 225,
  nodes: [
    { id: 'time', kind: 'axis', x: 16, y: 36, w: 352, tick: 20, role: 'neutral' },
    ...before,
    { id: 'last-clean', kind: 'block', x: 192, y: 36, role: 'pass', strong: true },
    { id: 'attack', kind: 'cross', x: 236, y: 36, size: 20, role: 'danger' },
    ...after,
    // The last clean snapshot, back as a new copy.
    { id: 'copy', kind: 'card', x: 140, y: 128, w: 124, h: 64, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'last-clean', to: 'copy', means: 'restores' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Snapshots, each with its time' },
    { role: 'danger', text: 'The attack, and the snapshots after it' },
    { role: 'pass', text: 'The last clean one, restored as a copy' },
  ],
  timeline: [],
  description:
    'Snapshots along a time line with the attack marked; the snapshots after it are red, and the last clean one before it comes back as a new copy.',
};
