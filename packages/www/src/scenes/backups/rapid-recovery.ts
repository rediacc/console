/**
 * rapid-recovery, row `lastClean` (the page's mechanism picture): snapshots on one time line, the attack among them;
 * the snapshots after the attack may hold the attacker's changes, so the restore picks the last one before it and
 * brings it back as a new copy.
 * Rows review r3: four legend items cut to three; the attacked copy is rapid r3's, not drawn here.
 * Rows review r5: "green swatch on a purple shape" (the pass item named the restored copy) and "8 to 10 px marks on
 * the time line". The legend now names the attack, the last clean snapshot (green, the block) and the copy (purple,
 * the card) each with its own colour; the snapshots sit above the time line, each with its own tick, not on it.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const SNAP_Y = 56;
const XS = [16, 60, 104, 148] as const;
const LAST = 192;
const ATTACK = 236;
const AFTER = [284, 328] as const;
const before: NodeSpec[] = XS.map((x, i) => ({
  id: `snapshot-${i}`,
  kind: 'block',
  x,
  y: SNAP_Y,
  role: 'neutral',
}));
const after: NodeSpec[] = AFTER.map((x, i) => ({
  id: `hit-${i}`,
  kind: 'block',
  x,
  y: SNAP_Y,
  role: 'danger',
}));

export const scene: Scene = {
  id: 'rapid-recovery',
  w: 400,
  h: 225,
  nodes: [
    ...before,
    { id: 'last-clean', kind: 'block', x: LAST, y: SNAP_Y, role: 'pass', strong: true },
    { id: 'attack', kind: 'cross', x: ATTACK, y: SNAP_Y - 4, size: 28, role: 'danger' },
    ...after,
    // Each snapshot keeps its time: a tick under each.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 88,
      w: 368,
      ticks: [...XS, LAST, ...AFTER].map((x) => x + 8),
      tick: 20,
      role: 'neutral',
    },
    // The last clean snapshot, back as a new copy.
    { id: 'copy', kind: 'card', x: 140, y: 148, w: 124, h: 56, role: 'copy' },
  ],
  edges: [{ id: 'restore', from: 'last-clean', to: 'copy', means: 'restores', atX: 200 }],
  labels: [],
  legend: [
    { role: 'danger', text: 'The attack, and the snapshots after it' },
    { role: 'pass', text: 'The last clean snapshot before it' },
    { role: 'copy', text: 'Restored from it as a new copy' },
  ],
  timeline: [],
  description:
    'Snapshots along a time line, each with its own tick, with the attack marked; the snapshots after it are red, and the last clean one before it comes back as a new copy.',
};
