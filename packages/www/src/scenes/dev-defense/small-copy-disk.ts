/**
 * safe-os-testing, row `smallCopy`: the test copy is thrown away when the test is done, and the live app was not
 * changed by it. Rows review r3: the picture showed freed disk blocks, infrastructure-costs' claim (its row `delete`
 * is that claim's home); it now shows the deleted copy and the live app untouched.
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
      y: 40,
      w: 144,
      h: 56,
      role: 'live',
      children: ['untouched'],
    },
    { id: 'untouched', kind: 'check', x: 124, y: 56, size: 20, role: 'pass' },
    {
      id: 'test-copy',
      kind: 'card',
      x: 224,
      y: 128,
      w: 160,
      h: 56,
      role: 'neutral',
      line: 'struck',
    },
  ],
  edges: [
    {
      id: 'fork',
      from: 'live',
      to: 'test-copy',
      role: 'copy',
      points: [
        { x: 88, y: 96 },
        { x: 88, y: 156 },
        { x: 220, y: 156 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'neutral', line: 'struck', text: 'The test copy, deleted when done' },
    { role: 'pass', text: 'Live app: not changed by the test' },
  ],
  timeline: [],
  description:
    'The live app with a check, and below it the test copy made from it, struck through: deleted, with the live app unchanged.',
};
