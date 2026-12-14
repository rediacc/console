/**
 * safe-os-testing, row `smallCopy`: the test copy is thrown away when the test is done, and the live app was not
 * changed by it. Rows review r3: the freed disk blocks were infrastructure-costs' claim (its row `delete`); this row
 * shows the deleted copy and the live app untouched. Rows review r4: the arrow ran from the live app straight to the
 * struck card, which read as "the live app becomes deleted"; now the live app makes a test copy (creates-copy,
 * dashed), and that copy, not the live app, is what is deleted (the kit's removed state).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'small-copy-disk',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'live',
      kind: 'card',
      x: 16,
      y: 32,
      w: 144,
      h: 56,
      role: 'live',
      children: ['untouched'],
    },
    { id: 'untouched', kind: 'check', x: 120, y: 48, size: 24, role: 'pass' },
    { id: 'test-copy', kind: 'card', x: 16, y: 136, w: 144, h: 56, role: 'copy' },
    {
      id: 'thrown-away',
      kind: 'card',
      x: 240,
      y: 136,
      w: 144,
      h: 56,
      role: 'neutral',
      state: 'removed',
    },
  ],
  edges: [
    { id: 'fork', from: 'live', to: 'test-copy', means: 'creates-copy' },
    { id: 'done', from: 'test-copy', to: 'thrown-away', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'pass', text: 'Live app: not changed by the test' },
    { role: 'copy', line: 'dashed', text: 'A test copy made from it' },
    { role: 'neutral', line: 'struck', text: 'The test copy, deleted when done' },
  ],
  timeline: [],
  description:
    'The live app with a check; below it a test copy made from it, and beside that the same copy struck through: deleted when the test is done, with the live app unchanged.',
};
