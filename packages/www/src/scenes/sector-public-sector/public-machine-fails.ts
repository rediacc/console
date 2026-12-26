/**
 * public-sector, row `machineFails`: data on shared storage is not on the failed machine's own disk, so the team
 * attaches it to a healthy machine; without shared storage, a copy pushed earlier to another server can be started
 * there. Sources: src/content/docs/en/setup-datastore.md (shared storage "movable between machines";
 * `rdc datastore attach <datastore> --to <machine>`), packages/cli/src/commands/datastore.ts (attach relocates a
 * shared datastore), src/content/docs/en/backup-restore-machine-copy.md (`rdc repo push` copies a repository to
 * another machine). Round 1 review: the storage is drawn attached to the failed machine, and the copy is a solid
 * purple machine of its own (it already exists), no longer a dashed line out of the failed machine. Round 2 review:
 * the move is a step the team runs (one `rdc datastore attach`), not automatic, and the legend says so; no recovery
 * time or data-loss figure is drawn or written, because none is measured. Round 3 review: the storage hung off the
 * failed machine as if it went down with it; it is now drawn outside both machines, linked to the failed one and
 * attached to the healthy one by the team's step.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'public-machine-fails',
  w: 400,
  h: 225,
  nodes: [
    // The machine that failed.
    {
      id: 'failed',
      kind: 'machine',
      x: 16,
      y: 24,
      w: 96,
      h: 64,
      role: 'danger',
      children: ['failed-mark'],
    },
    { id: 'failed-mark', kind: 'cross', x: 52, y: 44, size: 20, role: 'danger' },
    // Shared storage, a store of its own outside both machines (spread over other disks and machines).
    { id: 'storage', kind: 'store', x: 144, y: 128, w: 96, h: 64, role: 'neutral', lock: 'closed' },
    // The healthy machine the team attaches the storage to.
    { id: 'takes-over', kind: 'machine', x: 288, y: 24, w: 96, h: 64, role: 'live' },
    // Or: another server that already holds a copy made earlier (solid: it exists).
    { id: 'copy', kind: 'machine', x: 288, y: 136, w: 96, h: 64, role: 'copy' },
  ],
  edges: [
    // The storage was attached to the failed machine, from outside it...
    {
      id: 'attached',
      from: 'failed',
      to: 'storage',
      means: 'links',
      head: false,
      points: [
        { x: 64, y: 88 },
        { x: 64, y: 160 },
        { x: 144, y: 160 },
      ],
    },
    // ...and the team's step attaches it to the healthy one.
    {
      id: 'attach',
      from: 'storage',
      to: 'takes-over',
      means: 'moves-data',
      points: [
        { x: 192, y: 128 },
        { x: 192, y: 56 },
        { x: 284, y: 56 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'A machine fails' },
    { role: 'flow', mark: 'arrow', text: 'The team attaches the storage to another machine' },
    { role: 'copy', text: 'Or a copy made earlier, on another server' },
  ],
  timeline: [],
  description:
    'A failed machine, crossed out, linked to locked shared storage that sits outside both machines; the team attaches that storage to a healthy machine, and below it, a copy made earlier already sits on another server.',
};
