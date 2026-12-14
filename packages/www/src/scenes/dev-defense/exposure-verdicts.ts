/**
 * vulnerability-management, row `verdict`: three of the verdicts side by side; the exposed container stands out.
 * Rows review r3: "walled off" and "unknown" were the same grey; the picture now draws one grey thing only (the wall),
 * and "unknown" stays in the row's words.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'exposure-verdicts',
  w: 400,
  h: 225,
  nodes: [
    { id: 'exposed', kind: 'card', x: 16, y: 84, w: 96, h: 56, role: 'live', children: ['open'] },
    { id: 'open', kind: 'cross', x: 56, y: 104, role: 'danger' },
    {
      id: 'wall',
      kind: 'region',
      x: 140,
      y: 56,
      w: 120,
      h: 112,
      role: 'neutral',
      children: ['walled'],
    },
    { id: 'walled', kind: 'card', x: 152, y: 84, w: 96, h: 56, role: 'live' },
    {
      id: 'unaffected',
      kind: 'card',
      x: 288,
      y: 84,
      w: 96,
      h: 56,
      role: 'live',
      children: ['fine'],
    },
    { id: 'fine', kind: 'check', x: 328, y: 104, role: 'pass' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'danger', text: 'Exposed: a way in, start here' },
    { role: 'neutral', text: 'Vulnerable, but walled off' },
    { role: 'pass', text: 'Unaffected' },
  ],
  timeline: [],
  description:
    'Three running containers with their verdicts: one exposed and marked, one vulnerable but inside a wall, and one unaffected with a check.',
};
