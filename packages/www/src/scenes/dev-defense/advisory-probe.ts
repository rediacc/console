/**
 * continuous-security-testing, row `signed`: the advisory's signature is verified first, then a probe only reads a
 * running container's versions, settings and exposure. Rows review r3: the probe is a running step (blue), no longer
 * teal; teal is the running container alone.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'advisory-probe',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'advisory',
      kind: 'card',
      x: 16,
      y: 84,
      w: 96,
      h: 56,
      role: 'neutral',
      children: ['verified'],
    },
    { id: 'verified', kind: 'check', x: 84, y: 104, role: 'pass' },
    { id: 'probe', kind: 'card', x: 152, y: 84, w: 96, h: 56, role: 'flow' },
    { id: 'container', kind: 'card', x: 288, y: 84, w: 96, h: 56, role: 'live' },
  ],
  edges: [
    { id: 'then-probe', from: 'advisory', to: 'probe', role: 'neutral' },
    // Data comes out of the container; nothing goes in.
    { id: 'read', from: 'container', to: 'probe', role: 'flow' },
  ],
  labels: [],
  legend: [
    { role: 'pass', text: 'Signature verified first' },
    { role: 'flow', text: 'The probe only reads versions, settings, exposure' },
    { role: 'live', text: 'A running container, not changed' },
  ],
  timeline: [],
  description:
    'An advisory with a verified mark leads to a probe; the probe only reads from a running container, and nothing goes back into it.',
};
