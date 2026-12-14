/**
 * public-sector, row `machineFails`: a failed machine does not take the data with it. Shared storage, spread over
 * other disks and machines, is attached to a healthy machine; or a copy already sits on another server. Sources:
 * src/content/docs/en/setup-datastore.md (shared storage "movable between machines"; `rdc datastore attach
 * <datastore> --to <machine>`), packages/cli/src/commands/datastore.ts (attach relocates a shared datastore; the
 * old holder gives it up first), src/content/docs/en/backup-restore-machine-copy.md (`rdc repo push` copies a
 * repository to another machine, restored there as a running one).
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
    // Shared storage, not on the failed machine's own disk.
    { id: 'storage', kind: 'store', x: 152, y: 24, w: 96, h: 64, role: 'neutral' },
    // The healthy machine that takes the storage over.
    { id: 'takes-over', kind: 'machine', x: 288, y: 24, w: 96, h: 64, role: 'live' },
    // Or: another server that already holds a copy (the machine drawn in the copy's colour).
    { id: 'copy', kind: 'machine', x: 288, y: 136, w: 96, h: 64, role: 'copy' },
  ],
  edges: [
    { id: 'attach', from: 'storage', to: 'takes-over', means: 'moves-data' },
    {
      id: 'copied',
      from: 'failed',
      to: 'copy',
      means: 'creates-copy',
      points: [
        { x: 64, y: 88 },
        { x: 64, y: 168 },
        { x: 284, y: 168 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'A machine fails' },
    { role: 'flow', mark: 'arrow', text: 'Its shared storage moves to a healthy machine' },
    { role: 'copy', text: 'Or a copy waits on another server' },
  ],
  timeline: [],
  description:
    'A failed machine, crossed out; its shared storage beside it moves to a healthy machine, and below, a copy made earlier waits on another server.',
};
