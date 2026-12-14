/**
 * for-devops, row `sharedBlocks`: every copy points at production's one set of disk blocks, holds only its own change,
 * and is deleted when you are done with it. Source: src/content/docs/en/tutorial-forking.mdx (btrfs reflinks).
 * Rows review r4: the arrows hit different blocks, contradicting "same blocks": every copy now points at one shared
 * rail with a tooth into each of production's blocks; a finished copy is drawn removed (the row's second sentence).
 * Level 2: the share links are `shares` (copy, dashed); the removed copy is `state: 'removed'`.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const COPIES = [16, 92, 168, 244, 320];
const DONE = 4;

export const scene: Scene = {
  id: 'devops-many-copies',
  w: 400,
  h: 225,
  nodes: [
    // Production's disk blocks, and the one rail every copy points at.
    { id: 'production-blocks', kind: 'row', x: 36, y: 32, count: 12, role: 'live' },
    { id: 'shared', kind: 'rail', x: 36, y: 60, w: 328, row: 'production-blocks', role: 'live' },
    // The copies; the filled block in each is that copy's own change. The last one is done and deleted.
    ...COPIES.flatMap((x, i): NodeSpec[] =>
      i === DONE
        ? [
            {
              id: `copy-${i}`,
              kind: 'card' as const,
              x,
              y: 136,
              w: 64,
              h: 56,
              role: 'neutral' as const,
              state: 'removed' as const,
            },
          ]
        : [
            {
              id: `copy-${i}`,
              kind: 'card' as const,
              x,
              y: 136,
              w: 64,
              h: 56,
              role: 'copy' as const,
              children: [`change-${i}`],
            },
            {
              id: `change-${i}`,
              kind: 'block' as const,
              x: x + 20,
              y: 156,
              role: 'copy' as const,
              strong: true,
            },
          ]
    ),
  ],
  edges: COPIES.slice(0, DONE).map((x, i) => ({
    id: `shares-${i}`,
    from: `copy-${i}`,
    to: 'shared',
    means: 'shares' as const,
    role: 'copy' as const,
    points: [
      { x: x + 32, y: 136 },
      { x: x + 32, y: 64 },
    ],
  })),
  labels: [],
  legend: [
    { role: 'live', text: "Production's blocks, shared by every copy" },
    { role: 'copy', text: 'A copy holds only its own changes' },
    { role: 'neutral', line: 'struck', text: 'A copy you are done with is deleted' },
  ],
  timeline: [],
  description:
    "Production's row of disk blocks with one shared rail under it; four copies point up at that rail, each holding one filled block of its own changes, and a fifth copy, finished, is struck out.",
};
