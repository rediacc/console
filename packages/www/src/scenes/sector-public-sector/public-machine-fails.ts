/**
 * public-sector, row `machineFails`: data on shared storage is not on the failed machine's own disk, so the team
 * attaches it to a healthy machine; without shared storage, a copy pushed earlier to another server can be started
 * there. Sources: src/content/docs/en/setup-datastore.md (shared storage "movable between machines";
 * `rdc datastore attach <datastore> --to <machine>`), packages/cli/src/commands/datastore.ts (attach relocates a
 * shared datastore), src/content/docs/en/backup-restore-machine-copy.md (`rdc repo push` copies a repository to
 * another machine). Round 1 review: the storage is drawn attached to the failed machine, and the copy is a solid
 * purple machine of its own (it already exists), no longer a dashed line out of the failed machine. Round 2 review:
 * the move is a step the team runs (one `rdc datastore attach`), not automatic, and the legend says so; no recovery
 * time or data-loss figure is drawn or written, because none is measured.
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
    // Shared storage, attached to the failed machine but not on its own disk.
    { id: 'storage', kind: 'store', x: 16, y: 136, w: 96, h: 64, role: 'neutral', lock: 'closed' },
    // The healthy machine that takes the storage over.
    { id: 'takes-over', kind: 'machine', x: 288, y: 24, w: 96, h: 64, role: 'live' },
    // Or: another server that already holds a copy made earlier (solid: it exists).
    { id: 'copy', kind: 'machine', x: 288, y: 136, w: 96, h: 64, role: 'copy' },
  ],
  edges: [
    // The storage hangs off the failed machine...
    { id: 'attached', from: 'failed', to: 'storage', means: 'links', head: false },
    // ...and is attached to the healthy one.
    {
      id: 'attach',
      from: 'storage',
      to: 'takes-over',
      means: 'moves-data',
      points: [
        { x: 112, y: 168 },
        { x: 200, y: 168 },
        { x: 200, y: 56 },
        { x: 284, y: 56 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'A machine fails' },
    { role: 'flow', mark: 'arrow', text: 'The team moves its shared storage over' },
    { role: 'copy', text: 'Or a copy made earlier, on another server' },
  ],
  timeline: [],
  description:
    'A failed machine, crossed out, with locked shared storage attached below it; the team moves the storage to a healthy machine, and below that, a copy made earlier already sits on another server.',
};
