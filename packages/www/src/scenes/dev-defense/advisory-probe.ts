/**
 * continuous-security-testing, row `signed`: the advisory's signature is verified first, then a probe only reads a
 * running container's versions, settings and exposure. Rows review r4: no signature mark was drawn; the advisory now
 * carries a verified seal (a check badge), the probe is a tool (neutral) and blue is only the data it reads out of
 * the container (moves-data), and the picture fills the height.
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
      y: 64,
      w: 96,
      h: 96,
      role: 'neutral',
      children: ['verified'],
    },
    { id: 'verified', kind: 'badge', mark: 'check', x: 52, y: 100, size: 24, role: 'pass' },
    { id: 'probe', kind: 'window', x: 152, y: 64, w: 96, h: 96, role: 'neutral' },
    { id: 'container', kind: 'card', x: 288, y: 64, w: 96, h: 96, role: 'live' },
  ],
  edges: [
    { id: 'then-probe', from: 'advisory', to: 'probe', means: 'links' },
    // Data comes out of the container; nothing goes in.
    { id: 'read', from: 'container', to: 'probe', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'pass', text: 'Signature verified first' },
    { role: 'flow', text: 'The probe only reads versions, settings, exposure' },
    { role: 'live', text: 'A running container, not changed' },
  ],
  timeline: [],
  description:
    'An advisory with a verified seal leads to a probe; data only flows out of the running container into the probe, and nothing goes back into it.',
};
