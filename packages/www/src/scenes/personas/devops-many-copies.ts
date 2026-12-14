/**
 * for-devops, row `sharedBlocks`: many copies point at production's one set of disk blocks, and each holds only its
 * own change. Rows review r3: the 4-8 px block grid is gone (kit blocks, 20 units), and the composition (many copies
 * over one row of blocks) differs from the page's mechanism picture (for-devops: a fan of task copies) and from
 * environment-cloning's per-task row.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const COPIES = [20, 84, 148, 212, 276, 340];

export const scene: Scene = {
  id: 'devops-many-copies',
  w: 400,
  h: 225,
  nodes: [
    // Six copies; the filled block in each is that copy's own change.
    ...COPIES.flatMap((x, i) => [
      {
        id: `copy-${i}`,
        kind: 'card' as const,
        x,
        y: 40,
        w: 44,
        h: 44,
        role: 'copy' as const,
        children: [`change-${i}`],
      },
      {
        id: `change-${i}`,
        kind: 'block' as const,
        x: x + 12,
        y: 52,
        role: 'copy' as const,
        strong: true,
      },
    ]),
    // Production's disk blocks: one row, shared by every copy.
    { id: 'production-blocks', kind: 'row', x: 36, y: 164, count: 12, role: 'live' },
  ],
  edges: COPIES.map((x, i) => ({
    id: `shares-${i}`,
    from: `copy-${i}`,
    to: 'production-blocks',
    role: 'copy' as const,
    line: 'dashed' as const,
    atX: x + 22,
  })),
  labels: [],
  legend: [
    { role: 'live', text: "Production's disk blocks" },
    { role: 'copy', line: 'dashed', text: 'Every copy points at the same blocks' },
    { role: 'copy', text: "Filled block: a copy's own changes" },
  ],
  timeline: [],
  description:
    "Six copies in a row, each pointing down at the same row of production's disk blocks; each copy holds one filled block of its own changes.",
};
