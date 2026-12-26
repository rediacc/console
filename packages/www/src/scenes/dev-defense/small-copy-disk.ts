/**
 * safe-os-testing, row `smallCopy`: a bad update breaks only the copy, and deleting the copy throws the update away
 * with it; the live app never got it. Rows review r3: the freed disk blocks were infrastructure-costs' claim (its row
 * `delete`). Rows review r4: the live app makes a test copy (creates-copy, dashed), and that copy, not the live app,
 * is what is deleted (the kit's removed state). Rows review r5: the picture was generic (live, copy, struck copy)
 * and put a green swatch on a teal box; now the update is drawn going onto the copy only, it breaks the copy (a
 * cross), and the broken copy is deleted. Heading per the r5 rewrite ("A bad update dies with its copy").
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'small-copy-disk',
  w: 400,
  h: 225,
  nodes: [
    { id: 'live', kind: 'card', x: 140, y: 24, w: 112, h: 56, role: 'live' },
    { id: 'update', kind: 'window', x: 16, y: 132, w: 88, h: 64, role: 'neutral' },
    {
      id: 'test-copy',
      kind: 'card',
      x: 140,
      y: 136,
      w: 112,
      h: 56,
      role: 'copy',
      children: ['broken'],
    },
    { id: 'broken', kind: 'cross', x: 184, y: 152, size: 24, role: 'danger' },
    {
      id: 'thrown-away',
      kind: 'card',
      x: 288,
      y: 136,
      w: 96,
      h: 56,
      role: 'neutral',
      state: 'removed',
    },
  ],
  edges: [
    { id: 'fork', from: 'live', to: 'test-copy', means: 'creates-copy' },
    { id: 'apply', from: 'update', to: 'test-copy', means: 'moves-data' },
    { id: 'delete', from: 'test-copy', to: 'thrown-away', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'The update is tried on the copy' },
    { role: 'danger', mark: 'cross', text: 'A bad update breaks only the copy' },
    { role: 'neutral', line: 'struck', text: 'Delete the copy; the update goes with it' },
  ],
  timeline: [],
  description:
    'The live app above makes a test copy; an update goes onto the copy only and breaks it, and the broken copy is deleted, struck through, taking the update with it. The live app never got the update.',
};
