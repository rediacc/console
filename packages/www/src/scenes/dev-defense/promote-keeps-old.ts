/**
 * vulnerability-management, row `promote`: the tested copy is promoted to production, and the old data is kept as a
 * backup copy. Rows review r3: the passkey approval is drawn on the /ai page and this page's mechanism; this row is
 * re-angled to what happens to the old data.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'promote-keeps-old',
  w: 400,
  h: 225,
  nodes: [
    { id: 'tested', kind: 'card', x: 16, y: 40, w: 112, h: 48, role: 'copy', children: ['passes'] },
    { id: 'passes', kind: 'check', x: 104, y: 56, role: 'pass' },
    { id: 'production', kind: 'card', x: 272, y: 40, w: 112, h: 48, role: 'live' },
    { id: 'old', kind: 'store', x: 256, y: 136, w: 128, h: 56, role: 'copy' },
  ],
  edges: [
    { id: 'promote', from: 'tested', to: 'production', role: 'flow' },
    { id: 'keep', from: 'production', to: 'old', role: 'copy', atX: 320 },
  ],
  labels: [],
  legend: [
    { role: 'pass', text: 'Tested on the copy: checks pass' },
    { role: 'flow', text: 'Promoted: the copy goes live' },
    { role: 'copy', text: 'The old data, kept as a backup copy' },
  ],
  timeline: [],
  description:
    "A tested copy with a passing check is promoted to production, and production's old data goes down into a kept backup copy.",
};
