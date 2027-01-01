/**
 * for-devops, row `clusterCopy`: one command copies a cluster with its data, and the rebuild steps (provisioning nodes,
 * loading the data again) do not run. Source: docs/design/README.md "What is proven live" (cluster fork). The row names
 * no timing, so none is drawn.
 * Rows review r4: for-devops r4 repeated kubernetes r2 (the fork while the parent serves). This row is the DevOps
 * angle: the steps a rebuild would need never run. kubernetes keeps the fork timing and the parent's health checks.
 * Level 2: the copy is `creates-copy` (dashed purple); the skipped steps are EmptySlots `not-run`, not a struck card.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const cluster = (prefix: string, x: number, role: 'live' | 'copy') => [
  {
    id: `${prefix}`,
    kind: 'region' as const,
    x,
    y: 24,
    w: 136,
    h: 112,
    role,
    children: [`${prefix}-node-a`, `${prefix}-node-b`, `${prefix}-data`],
  },
  { id: `${prefix}-node-a`, kind: 'machine' as const, x: x + 12, y: 36, w: 52, h: 44, role },
  { id: `${prefix}-node-b`, kind: 'machine' as const, x: x + 72, y: 36, w: 52, h: 44, role },
  { id: `${prefix}-data`, kind: 'row' as const, x: x + 16, y: 100, count: 4, role },
];

export const scene: Scene = {
  id: 'cluster-no-reprovision',
  w: 400,
  h: 225,
  nodes: [
    ...cluster('cluster', 16, 'live'),
    ...cluster('copy', 248, 'copy'),
    // The two rebuild steps that do not run: provisioning the nodes, loading the data again.
    {
      id: 'provision',
      kind: 'empty',
      x: 112,
      y: 160,
      w: 72,
      h: 40,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
    },
    {
      id: 'reseed',
      kind: 'empty',
      x: 216,
      y: 160,
      w: 72,
      h: 40,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
    },
  ],
  edges: [{ id: 'copy-cluster', from: 'cluster', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'live', text: 'The cluster and its data' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'One command copies it, data included' },
    { role: 'neutral', empty: 'not-run', text: 'No provisioning, no re-seeding' },
  ],
  timeline: [],
  description:
    'A cluster of two nodes and its data is copied whole, data included, into a second cluster; below, the two rebuild steps, provisioning and re-seeding, are empty slots that never run.',
};
