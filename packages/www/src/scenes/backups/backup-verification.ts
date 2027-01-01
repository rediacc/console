/**
 * backup-verification, row `testRestore` (the page's mechanism picture): the snapshot is restored from the store as a
 * temporary copy, compared with the source, and the copy is deleted afterwards.
 * Rows review r3: four legend items cut to three; the temporary copy is drawn struck (deleted afterwards).
 * Level 2 (r5): the deleted copy is `removed` (the kit's one strike, grey); the compare lines are plain links.
 * Rows review r5: "the temporary copy is struck mid-compare". The copy is drawn twice, in order: whole (a copy) while
 * the compare runs and the match is found, then, after the match, struck at the right: deleted afterwards.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-verification',
  w: 400,
  h: 225,
  nodes: [
    // The source repository and its snapshot in the store.
    { id: 'source', kind: 'card', x: 16, y: 24, w: 112, h: 48, role: 'live' },
    { id: 'store', kind: 'store', x: 16, y: 152, w: 112, h: 48, role: 'neutral' },
    // The temporary copy, restored from the store, compared with the source.
    { id: 'temp', kind: 'card', x: 168, y: 152, w: 96, h: 48, role: 'copy' },
    { id: 'match', kind: 'check', x: 204, y: 92, size: 24, role: 'pass' },
    // After the match: the same copy, deleted.
    {
      id: 'deleted',
      kind: 'card',
      x: 288,
      y: 152,
      w: 96,
      h: 48,
      role: 'neutral',
      state: 'removed',
    },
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
        { x: 128, y: 48 },
        { x: 216, y: 48 },
        { x: 216, y: 88 },
      ],
    },
    {
      id: 'compare-copy',
      from: 'temp',
      to: 'match',
      means: 'links',
      head: false,
      points: [
        { x: 216, y: 148 },
        { x: 216, y: 120 },
      ],
    },
    {
      id: 'then-deleted',
      from: 'match',
      to: 'deleted',
      means: 'links',
      points: [
        { x: 232, y: 104 },
        { x: 336, y: 104 },
        { x: 336, y: 148 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'copy', text: 'A temporary copy, restored from the store' },
    { role: 'pass', mark: 'tick', text: 'Compared with the source: it matches' },
    { role: 'neutral', line: 'struck', text: 'Only then is the copy deleted' },
  ],
  timeline: [],
  description:
    'The source repository above, its snapshot in the store below; the snapshot is restored as a temporary copy, the copy is compared with the source and the two match, and only after that is the copy deleted, struck through at the right.',
};
