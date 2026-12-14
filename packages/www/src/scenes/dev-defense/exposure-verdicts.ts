/**
 * vulnerability-management, row `verdict`: an exposed container, a vulnerable one walled off, and an unaffected one
 * side by side; the exposed container stands out. Rows review r3: "walled off" and "unknown" were the same grey; the
 * picture draws one grey thing only (the wall). Rows review r4: the body listed four verdicts and the picture three;
 * the row copy now names the three drawn, and the marks are 24 units. Rows review r5: the vulnerable container
 * behind the wall carried no mark; both vulnerable containers now carry the hole (a cross), and what tells them apart
 * is drawn: a way in from outside reaches the exposed one (attacks), and stops at the wall of the other (denied).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'exposure-verdicts',
  w: 400,
  h: 225,
  nodes: [
    // Outside: where a way in would come from.
    { id: 'outside', kind: 'cloud', x: 152, y: 16, w: 96, h: 56, role: 'neutral' },
    { id: 'exposed', kind: 'card', x: 16, y: 136, w: 96, h: 56, role: 'live', children: ['open'] },
    { id: 'open', kind: 'cross', x: 52, y: 152, size: 24, role: 'danger' },
    {
      id: 'wall',
      kind: 'region',
      x: 140,
      y: 112,
      w: 120,
      h: 96,
      role: 'neutral',
      children: ['walled', 'walled-hole'],
    },
    {
      id: 'walled',
      kind: 'card',
      x: 152,
      y: 136,
      w: 96,
      h: 56,
      role: 'live',
      children: ['walled-hole'],
    },
    { id: 'walled-hole', kind: 'cross', x: 188, y: 152, size: 24, role: 'danger' },
    {
      id: 'unaffected',
      kind: 'card',
      x: 288,
      y: 136,
      w: 96,
      h: 56,
      role: 'live',
      children: ['fine'],
    },
    { id: 'fine', kind: 'check', x: 324, y: 152, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'way-in', from: 'outside', to: 'exposed', means: 'attacks' },
    { id: 'walled-off', from: 'outside', to: 'wall', means: 'denied' },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'Vulnerable; exposed where a way in reaches' },
    { role: 'danger', mark: 'stop', text: 'Walled off: the way in stops' },
    { role: 'pass', mark: 'tick', text: 'Unaffected' },
  ],
  timeline: [],
  description:
    'Three running containers with their verdicts: two carry a known hole, and a way in from outside reaches the first (exposed) but stops at the wall around the second; the third is unaffected, with a check.',
};
