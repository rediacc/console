/**
 * kubernetes-cluster-mobility, row `fork`: a single-node cluster forked in about 85 s while the parent kept
 * answering health checks. Source: docs/design/README.md "What is proven live" (about 85 s single node; the parent
 * served 4941 of 4943 health samples during it). The row copy names 85 s.
 * Rows review r4 (kubernetes r2): the fork arrow was solid and the health checks were not tied to the parent. Now
 * the checks sit inside the parent's own card, over the same span as the 85 s bar, and the fork is dashed purple
 * (`creates-copy`).
 * Rows review r5 (kubernetes r2): the 85 s bar had no scale. Now a time axis runs under it with a tick every half
 * minute (72 units per 30 s, so 85 s is 204 units long), and the bar ends just short of the third half minute.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const CHECK_X = [164, 212, 260, 308, 356] as const;

export const scene: Scene = {
  id: 'cluster-fork',
  w: 400,
  h: 225,
  nodes: [
    // The parent: its data, and its health checks passing while it is forked.
    {
      id: 'parent',
      kind: 'card',
      x: 16,
      y: 24,
      w: 368,
      h: 64,
      role: 'live',
      children: ['parent-data', ...CHECK_X.map((_, i) => `health-${i}`)],
    },
    { id: 'parent-data', kind: 'row', x: 32, y: 44, count: 3, role: 'live' },
    ...CHECK_X.map((x, i) => ({
      id: `health-${i}`,
      kind: 'check' as const,
      x,
      y: 44,
      size: 20,
      role: 'pass' as const,
    })),
    // The fork, and how long forking took (about 85 s), under the same span.
    {
      id: 'fork',
      kind: 'card',
      x: 16,
      y: 136,
      w: 112,
      h: 64,
      role: 'copy',
      children: ['fork-data'],
    },
    { id: 'fork-data', kind: 'row', x: 32, y: 156, count: 3, role: 'copy' },
    { id: 'forking', kind: 'bar', x: 160, y: 144, w: 204, h: 20, role: 'flow' },
    // The scale: a tick every 30 s (0, 30, 60, 90 s).
    {
      id: 'scale',
      kind: 'axis',
      x: 160,
      y: 172,
      w: 216,
      ticks: [160, 232, 304, 376],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [{ id: 'clone', from: 'parent', to: 'fork', means: 'creates-copy', atX: 72 }],
  labels: [],
  legend: [
    { role: 'copy', text: 'The fork, sharing unchanged data' },
    { role: 'flow', text: 'Forked in about 85 s, half-minute ticks' },
    { role: 'pass', mark: 'tick', text: 'The parent keeps answering health checks' },
  ],
  timeline: [],
  description:
    'A running cluster whose own health checks keep passing while it is forked; below, its fork, and a bar for the fork, about 85 s, over a time axis ticked every half minute, under the same span as the checks.',
  figures: [{ text: '85 s', drawn: 'forking' }],
};
