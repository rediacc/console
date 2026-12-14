/**
 * instant-recovery, row `wholeBack` (the page's mechanism picture): one snapshot brings the whole app back together
 * as a new copy: containers, data, settings and network, four parts in one restore rather than files one by one.
 * Rows review r3: the broken red box (the red-X-beside-a-copy repeat) is gone; the picture keeps to "whole, from one".
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// The four parts the restore brings back: containers, data, settings, network.
const PARTS = ['containers', 'data', 'settings', 'network'];
const parts: NodeSpec[] = PARTS.flatMap((p, i): NodeSpec[] => [
  { id: `${p}-part`, kind: 'card', x: 224, y: 40 + i * 40, w: 144, h: 32, role: 'copy' },
  { id: `${p}-mark`, kind: 'block', x: 232, y: 46 + i * 40 - 2, role: 'copy', strong: true },
]);

export const scene: Scene = {
  id: 'instant-recovery',
  w: 400,
  h: 225,
  nodes: [
    // One snapshot in the store.
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 76,
      w: 112,
      h: 72,
      role: 'neutral',
      lock: 'closed',
      children: ['snapshot'],
    },
    { id: 'snapshot', kind: 'block', x: 72, y: 104, role: 'neutral', strong: true },
    // The whole app, back together as one new copy.
    {
      id: 'copy',
      kind: 'card',
      x: 208,
      y: 24,
      w: 176,
      h: 176,
      role: 'copy',
      children: parts.map((n) => n.id),
    },
    ...parts,
  ],
  edges: [{ id: 'restore', from: 'store', to: 'copy', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'One snapshot: one saved point in time' },
    { role: 'flow', text: 'One restore, not file by file' },
    { role: 'copy', text: 'Back together: containers, data, settings, network' },
  ],
  timeline: [],
  description:
    'One snapshot in the locked store comes back in a single restore as a new copy holding all four parts of the app: containers, data, settings and network.',
};
