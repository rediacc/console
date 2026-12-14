/**
 * data-sovereignty, row `keys` (the page's mechanism picture): Rediacc holds no key, so it has no way into the
 * customer's repositories: its path ends on an empty slot short of them.
 * Rows review r3 (data-sovereignty R1): no red barrier for a good thing, and the "key stays with you" picture is
 * encryption's (one home per claim); this one is the vendor-access outcome.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'data-sovereignty',
  w: 400,
  h: 225,
  nodes: [
    // The customer's machines and repositories.
    { id: 'machine-a', kind: 'machine', x: 16, y: 40, w: 96, h: 64, role: 'live' },
    { id: 'machine-b', kind: 'machine', x: 16, y: 124, w: 96, h: 64, role: 'live' },
    // Rediacc's side: its way toward them leads to nothing.
    { id: 'rediacc', kind: 'cloud', x: 272, y: 84, w: 112, h: 64, role: 'neutral' },
    { id: 'nothing', kind: 'empty', x: 176, y: 104, outcome: 'none', role: 'neutral' },
  ],
  edges: [{ id: 'no-way-in', from: 'rediacc', to: 'nothing', role: 'neutral', outcome: 'none' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Your machines and repositories' },
    { role: 'neutral', text: 'Rediacc: no key, so no way in' },
  ],
  timeline: [],
  description:
    "Rediacc's side reaches toward the customer's machines, and its path ends on an empty slot short of them: it holds no key.",
};
