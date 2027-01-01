/**
 * continuous-security-testing, row `signed`: the advisory's signature is verified first, then a probe only reads a
 * running container's versions, settings and exposure. Rows review r4: no signature mark was drawn; the advisory now
 * carries a verified seal (a check badge), the probe is a tool (neutral) and blue is only the data it reads out of
 * the container (moves-data), and the picture fills the height. Rows review r5: no advisory was drawn (a grey box)
 * and the circled check read oddly; the advisory is now a document window, its verified signature a plain check on
 * it, and the probe a grey box the blue reading flows into.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'advisory-probe',
  w: 400,
  h: 225,
  nodes: [
    // The advisory: a published notice, its signature verified (the check on it).
    {
      id: 'advisory',
      kind: 'window',
      x: 16,
      y: 56,
      w: 112,
      h: 112,
      role: 'neutral',
      children: ['verified'],
    },
    { id: 'verified', kind: 'check', x: 88, y: 128, size: 24, role: 'pass' },
    { id: 'probe', kind: 'card', x: 168, y: 80, w: 64, h: 64, role: 'neutral' },
    { id: 'container', kind: 'card', x: 272, y: 56, w: 112, h: 112, role: 'live' },
  ],
  edges: [
    { id: 'then-probe', from: 'advisory', to: 'probe', means: 'links' },
    // Data comes out of the container; nothing goes in.
    { id: 'read', from: 'container', to: 'probe', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'pass', mark: 'tick', text: "The advisory's signature, verified first" },
    { role: 'flow', mark: 'arrow', text: 'The probe only reads versions, settings, exposure' },
    { role: 'live', text: 'A running container, not changed' },
  ],
  timeline: [],
  description:
    'An advisory document with its signature checked leads to a probe; data only flows out of the running container into the probe, and nothing goes back into it.',
};
