/**
 * for-devops, row `clusterCopy`: one command copies a cluster with its data; nothing is provisioned or re-seeded.
 * Source: docs/design/README.md "What is proven live" (cluster fork). The row names no timing, so none is drawn.
 * Rows review r3: the crossed-out steps are one struck card (removed), not red crosses that read as failures.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const cluster = (prefix: string, x: number, role: 'live' | 'copy') => [
  {
    id: `${prefix}`,
    kind: 'region' as const,
    x,
    y: 32,
    w: 136,
    h: 112,
    role,
    children: [`${prefix}-node-a`, `${prefix}-node-b`, `${prefix}-data`],
  },
  { id: `${prefix}-node-a`, kind: 'machine' as const, x: x + 12, y: 44, w: 52, h: 44, role },
  { id: `${prefix}-node-b`, kind: 'machine' as const, x: x + 72, y: 44, w: 52, h: 44, role },
  { id: `${prefix}-data`, kind: 'row' as const, x: x + 16, y: 108, count: 4, role },
];

export const scene: Scene = {
  id: 'cluster-no-reprovision',
  w: 400,
  h: 225,
  nodes: [
    ...cluster('cluster', 16, 'live'),
    ...cluster('copy', 248, 'copy'),
    // The rebuild that does not happen: provisioning machines and loading the data again.
    { id: 'rebuild', kind: 'card', x: 132, y: 168, w: 136, h: 36, role: 'neutral', line: 'struck' },
  ],
  edges: [{ id: 'copy-cluster', from: 'cluster', to: 'copy', role: 'copy' }],
  labels: [],
  legend: [
    { role: 'live', text: 'The cluster and its data' },
    { role: 'copy', text: 'One command: a copy, data included' },
    { role: 'neutral', line: 'struck', text: 'No re-provisioning, no re-seeding' },
  ],
  timeline: [],
  description:
    'A cluster of two nodes and its data blocks is copied whole into a second cluster with the same data; below, a rebuild step is struck out.',
};
