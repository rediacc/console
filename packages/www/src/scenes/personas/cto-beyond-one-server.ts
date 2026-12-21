/**
 * for-ctos, row `beyondOneServer`: Rediacc starts on one server and grows past it in four steps, drawn left to right
 * as a staircase: one server; several servers that apps copy and move between; storage shared by several machines;
 * a cluster of machines working as one. One idea (growth), no number drawn (the row's 21.6 s is a cluster move's
 * downtime, not what this picture shows).
 * Sources: src/content/docs/en/setup-datastore.md (a local datastore on the server's own disk; shared storage on an
 * external Ceph cluster, movable between machines with `rdc datastore attach <datastore> --to <machine>`),
 * src/content/docs/en/backup-restore-machine-copy.md (`rdc repo push`), src/content/docs/en/repositories-migrate.md
 * (`rdc repo migrate`), src/content/docs/en/kubernetes.md (`rdc cluster fork`, `rdc cluster migrate`).
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

/** The cluster's machines, stacked inside its region. */
const CLUSTER_Y = [36, 84, 132] as const;

export const scene: Scene = {
  id: 'cto-beyond-one-server',
  w: 400,
  h: 225,
  nodes: [
    // 1. One server.
    { id: 'one', kind: 'machine', x: 16, y: 136, w: 56, h: 40, role: 'live' },
    // 2. Several servers: an app copies or moves from one to the other.
    { id: 'pair-a', kind: 'machine', x: 88, y: 72, w: 56, h: 40, role: 'live' },
    { id: 'pair-b', kind: 'machine', x: 88, y: 136, w: 56, h: 40, role: 'live' },
    // 3. Shared storage: one store under several machines.
    { id: 'shared-a', kind: 'machine', x: 160, y: 72, w: 48, h: 40, role: 'live' },
    { id: 'shared-b', kind: 'machine', x: 216, y: 72, w: 48, h: 40, role: 'live' },
    { id: 'shared-store', kind: 'rail', x: 160, y: 152, w: 104, role: 'neutral' },
    // 4. A cluster: machines working as one.
    {
      id: 'cluster',
      kind: 'region',
      x: 280,
      y: 24,
      w: 104,
      h: 184,
      role: 'neutral',
      children: CLUSTER_Y.map((_, i) => `node-${i}`),
    },
    ...CLUSTER_Y.map(
      (y, i): NodeSpec => ({
        id: `node-${i}`,
        kind: 'machine',
        x: 296,
        y,
        w: 72,
        h: 36,
        role: 'live',
      })
    ),
  ],
  edges: [
    { id: 'move', from: 'pair-a', to: 'pair-b', means: 'moves-data' },
    { id: 'uses-a', from: 'shared-a', to: 'shared-store', means: 'shares', role: 'neutral' },
    { id: 'uses-b', from: 'shared-b', to: 'shared-store', means: 'shares', role: 'neutral' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'Apps copy and move between your servers' },
    { role: 'neutral', line: 'dashed', text: 'Storage shared by several machines' },
    { role: 'neutral', text: 'A cluster: machines working as one' },
  ],
  timeline: [],
  description:
    'Four steps rising left to right: one server; two servers with an app moving between them; two machines on one shared storage; a cluster of three machines working as one.',
};
