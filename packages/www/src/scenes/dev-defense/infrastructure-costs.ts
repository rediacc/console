/**
 * infrastructure-costs, row `changes` and the page's mechanism picture: one disk holds the original's blocks once
 * and, per copy, only that copy's own changes. Rows review r3: this page is the home of "disk only for changes"
 * (env-cloning's perTask and for-devops draw copies per task, not the disk). Rows review r4 (level 2): the ties
 * from each card to its blocks are plain relations (links, grey), not teal or purple connectors. Rows review r5: the
 * copies were never shown sharing the original's blocks; each copy now reaches the original's blocks over one
 * dashed share line (the kit's `shares`), and its own change block sits on the disk straight under it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'infrastructure-costs',
  w: 400,
  h: 225,
  nodes: [
    { id: 'original', kind: 'card', x: 16, y: 32, w: 128, h: 48, role: 'live' },
    { id: 'copy-a', kind: 'card', x: 204, y: 32, w: 48, h: 48, role: 'copy' },
    { id: 'copy-b', kind: 'card', x: 264, y: 32, w: 48, h: 48, role: 'copy' },
    { id: 'copy-c', kind: 'card', x: 324, y: 32, w: 48, h: 48, role: 'copy' },
    // The one disk: the original's blocks stored once, then each copy's one block of changes, under that copy.
    {
      id: 'disk',
      kind: 'card',
      x: 16,
      y: 136,
      w: 368,
      h: 56,
      role: 'neutral',
      children: ['shared', 'own-a', 'own-b', 'own-c'],
    },
    { id: 'shared', kind: 'row', x: 32, y: 152, count: 6, role: 'live' },
    { id: 'own-a', kind: 'block', x: 216, y: 152, role: 'copy', strong: true },
    { id: 'own-b', kind: 'block', x: 276, y: 152, role: 'copy', strong: true },
    { id: 'own-c', kind: 'block', x: 336, y: 152, role: 'copy', strong: true },
  ],
  edges: [
    { id: 'original-blocks', from: 'original', to: 'shared', means: 'links', head: false, atX: 72 },
    // Every copy reads the same blocks: one dashed share line each, joining over the disk.
    ...(['a', 'b', 'c'] as const).map((c, i) => ({
      id: `${c}-shares`,
      from: `copy-${c}`,
      to: 'shared',
      means: 'shares' as const,
      role: 'copy' as const,
      points: [
        { x: 228 + 60 * i, y: 80 },
        { x: 228 + 60 * i, y: 108 },
        { x: 152, y: 108 },
        { x: 152, y: 148 },
      ],
    })),
  ],
  labels: [],
  legend: [
    { role: 'live', text: "The original's blocks, stored once" },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'Every copy shares those same blocks' },
    { role: 'copy', text: 'Each copy adds only its own changes' },
  ],
  timeline: [],
  description:
    "One disk under an original and three copies: the original's blocks are stored once, every copy reaches those same blocks over a dashed share line, and each copy adds only one small block of its own changes, under it.",
};
