/**
 * backup-verification, row `testRestore` (the page's mechanism picture): the snapshot is restored from the store as a
 * temporary copy, compared with the source, and the copy is deleted afterwards.
 * Rows review r3: four legend items cut to three; the temporary copy is drawn struck (deleted afterwards).
 * Level 2 (r5): the deleted copy is `removed` (the kit's one strike, grey); the compare lines are plain links.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-verification',
  w: 400,
  h: 225,
  nodes: [
    // The source repository and its snapshot in the store.
    { id: 'source', kind: 'card', x: 16, y: 32, w: 128, h: 56, role: 'live' },
    { id: 'store', kind: 'store', x: 16, y: 136, w: 128, h: 56, role: 'neutral' },
    // The temporary copy, deleted after the compare.
    { id: 'temp', kind: 'card', x: 200, y: 136, w: 112, h: 56, role: 'neutral', state: 'removed' },
    // The compare: it matches.
    { id: 'match', kind: 'check', x: 336, y: 84, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'restore', from: 'store', to: 'temp', means: 'restores' },
    {
      id: 'compare-source',
      from: 'source',
      to: 'match',
      means: 'links',
      head: false,
      points: [
        { x: 144, y: 60 },
        { x: 348, y: 60 },
        { x: 348, y: 80 },
      ],
    },
    {
      id: 'compare-copy',
      from: 'temp',
      to: 'match',
      means: 'links',
      head: false,
      points: [
        { x: 312, y: 164 },
        { x: 348, y: 164 },
        { x: 348, y: 112 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'Restored from the store as a temporary copy' },
    { role: 'pass', text: 'Compared: it matches the source' },
    { role: 'neutral', line: 'struck', text: 'The copy is deleted afterwards' },
  ],
  timeline: [],
  description:
    'The source repository above, its snapshot in the store below; the snapshot is restored as a temporary copy, compared with the source, the two match, and the copy is deleted, struck through.',
};
