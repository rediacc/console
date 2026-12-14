/**
 * kubernetes-cluster-mobility, row `fork`: a single-node cluster forked in about 85 s while the parent kept
 * answering health checks. Source: docs/design/README.md "What is proven live" (about 85 s single node; the parent
 * served 4941 of 4943 health samples during it). The row copy names 85 s.
 * Rows review r3 (kubernetes R2): the 85 s is drawn, one bar the length of the fork, with its own legend entry.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const CHECK_X = [16, 64, 112, 160, 208, 256, 304, 352];

export const scene: Scene = {
  id: 'cluster-fork',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'parent',
      kind: 'card',
      x: 16,
      y: 24,
      w: 128,
      h: 56,
      role: 'live',
      children: ['parent-data'],
    },
    { id: 'parent-data', kind: 'row', x: 28, y: 40, count: 3, role: 'live' },
    {
      id: 'fork',
      kind: 'card',
      x: 256,
      y: 24,
      w: 128,
      h: 56,
      role: 'copy',
      children: ['fork-data'],
    },
    { id: 'fork-data', kind: 'row', x: 268, y: 40, count: 3, role: 'copy' },
    // The fork, about 85 s.
    { id: 'forking', kind: 'bar', x: 16, y: 112, w: 368, role: 'flow' },
    // The parent's health checks over the same time.
    ...CHECK_X.map((x, i) => ({
      id: `health-${i}`,
      kind: 'check' as const,
      x,
      y: 152,
      size: 20,
      role: 'pass' as const,
    })),
  ],
  edges: [{ id: 'clone', from: 'parent', to: 'fork', role: 'copy' }],
  labels: [],
  legend: [
    { role: 'copy', text: 'The fork, sharing unchanged data' },
    { role: 'flow', text: 'Forking took about 85 s' },
    { role: 'pass', text: 'The parent keeps answering health checks' },
  ],
  timeline: [],
  description:
    'A running cluster and its fork; under them one bar for the fork, about 85 s, and a row of passing health checks for the parent over the same time.',
  figures: ['85 s'],
};
