/**
 * infrastructure-costs, row `changes` and the page's mechanism picture: one disk holds the original's blocks once
 * and, per copy, only that copy's own changes. Rows review r3: this page is the home of "disk only for changes"
 * (env-cloning's perTask and for-devops draw copies per task, not the disk). Rows review r4 (level 2): the ties
 * from each card to its blocks are plain relations (links, grey), not teal or purple connectors.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'infrastructure-costs',
  w: 400,
  h: 225,
  nodes: [
    { id: 'original', kind: 'card', x: 32, y: 40, w: 128, h: 48, role: 'live' },
    { id: 'copy-a', kind: 'card', x: 204, y: 40, w: 44, h: 48, role: 'copy' },
    { id: 'copy-b', kind: 'card', x: 260, y: 40, w: 44, h: 48, role: 'copy' },
    { id: 'copy-c', kind: 'card', x: 316, y: 40, w: 44, h: 48, role: 'copy' },
    // The one disk: the original's blocks stored once, then one small block per copy, then free space.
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
    { id: 'own-b', kind: 'block', x: 272, y: 152, role: 'copy', strong: true },
    { id: 'own-c', kind: 'block', x: 328, y: 152, role: 'copy', strong: true },
  ],
  edges: [
    { id: 'original-blocks', from: 'original', to: 'shared', means: 'links', head: false, atX: 96 },
    { id: 'a-blocks', from: 'copy-a', to: 'own-a', means: 'links', head: false },
    { id: 'b-blocks', from: 'copy-b', to: 'own-b', means: 'links', head: false },
    { id: 'c-blocks', from: 'copy-c', to: 'own-c', means: 'links', head: false },
  ],
  labels: [],
  legend: [
    { role: 'live', text: "The original's blocks, stored once" },
    { role: 'copy', text: 'Each copy adds only its own changes' },
  ],
  timeline: [],
  description:
    "One disk under an original and three copies: the original's blocks are stored once, and each copy adds only one small block of its own changes.",
};
