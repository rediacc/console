/**
 * cloud-outage-protection, row `offsite`: backups go to a store on another site, so losing the machine's site does
 * not lose its backups.
 * Rows review r4 (repeats: cloud-outage r2 ~ immutable-backups r2, same picture and same claim). "Only the changed
 * 4 MiB pieces" has its one home on immutable-backups r2 (backup-runs-incremental); this row now claims the other
 * site: two sites, the machine on one, the store on the other, each backup crossing between them. No pieces drawn.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'changed-cells-offsite',
  w: 400,
  h: 225,
  nodes: [
    // The machine's own site.
    {
      id: 'site-a',
      kind: 'region',
      x: 16,
      y: 40,
      w: 144,
      h: 144,
      role: 'neutral',
      children: ['machine'],
    },
    { id: 'machine', kind: 'machine', x: 40, y: 80, w: 96, h: 64, role: 'live' },
    // Another site, with the backup store.
    {
      id: 'site-b',
      kind: 'region',
      x: 240,
      y: 40,
      w: 144,
      h: 144,
      role: 'neutral',
      children: ['store'],
    },
    { id: 'store', kind: 'store', x: 256, y: 84, w: 112, h: 56, role: 'neutral' },
  ],
  edges: [{ id: 'backup', from: 'machine', to: 'store', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Your machine, on its own site' },
    { role: 'flow', mark: 'arrow', text: 'Each backup leaves for another site' },
    { role: 'neutral', text: 'The backup store, on that other site' },
  ],
  timeline: [],
  description:
    "Two sites: the machine on one, the backup store on the other; each backup crosses from the machine's site to the store's.",
};
