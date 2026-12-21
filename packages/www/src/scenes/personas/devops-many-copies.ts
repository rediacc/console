/**
 * for-devops, row `sharedBlocks`: every copy points at production's one set of disk blocks, holds only its own change,
 * and is deleted when its user is done with it. Source: src/content/docs/en/tutorial-forking.mdx (btrfs reflinks).
 * Rows review r4: the arrows hit different blocks, contradicting "same blocks": every copy now points at one shared
 * rail with a tooth into each of production's blocks; a finished copy is drawn removed (the row's second sentence).
 * Rows review r5 (for-devops r1): twelve 20-unit cells read as tiny. Production's disk is now six large blocks (cards,
 * 40 x 32) on one shared rail, and each copy's own change is a large block too; three copies and one deleted copy.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const BLOCKS = [40, 96, 152, 208, 264, 320] as const;
const COPIES = [16, 112, 208, 304] as const;
const DONE = 3;

export const scene: Scene = {
  id: 'devops-many-copies',
  w: 400,
  h: 225,
  nodes: [
    // Production's disk blocks, each tied to the one rail every copy points at.
    ...BLOCKS.flatMap((x, i): NodeSpec[] => [
      { id: `block-${i}`, kind: 'card', x, y: 16, w: 40, h: 32, role: 'live' },
      {
        id: `tooth-${i}`,
        kind: 'line',
        x: x + 20,
        y: 48,
        to: [{ x: x + 20, y: 72 }],
        role: 'neutral',
      },
    ]),
    { id: 'shared', kind: 'rail', x: 40, y: 72, w: 320, role: 'live' },
    // The copies; the filled block in each is that copy's own change. The last one is done and deleted.
    ...COPIES.flatMap((x, i): NodeSpec[] =>
      i === DONE
        ? [
            {
              id: `copy-${i}`,
              kind: 'card',
              x,
              y: 128,
              w: 80,
              h: 72,
              role: 'neutral',
              state: 'removed',
            },
          ]
        : [
            {
              id: `copy-${i}`,
              kind: 'card',
              x,
              y: 128,
              w: 80,
              h: 72,
              role: 'copy',
              children: [`change-${i}`],
            },
            {
              id: `change-${i}`,
              kind: 'card',
              x: x + 20,
              y: 148,
              w: 40,
              h: 32,
              role: 'copy',
              fillRole: 'copy',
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
      { x: x + 40, y: 128 },
      { x: x + 40, y: 76 },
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
    "Production's six disk blocks tied to one shared rail; three copies point up at that rail, each holding one block of its own changes, and a fourth copy, finished, is struck out.",
};
