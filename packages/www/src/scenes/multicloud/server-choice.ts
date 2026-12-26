/**
 * data-sovereignty, row `host`: one setup command adds machines on the customer's own site, in an EU cloud region,
 * or both. Rows review r3 (data-sovereignty R2): the EU region is a cloud with a machine in it, no ring of stars
 * (it read as a loading spinner).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'server-choice',
  w: 400,
  h: 225,
  nodes: [
    { id: 'command', kind: 'window', x: 16, y: 80, w: 96, h: 64, role: 'neutral' },
    // The customer's own site, two servers.
    {
      id: 'own-site',
      kind: 'region',
      x: 200,
      y: 16,
      w: 184,
      h: 88,
      role: 'neutral',
      children: ['local-a', 'local-b'],
    },
    { id: 'local-a', kind: 'machine', x: 216, y: 28, w: 72, h: 64, role: 'live' },
    { id: 'local-b', kind: 'machine', x: 300, y: 28, w: 72, h: 64, role: 'live' },
    // An EU cloud region, a machine in it.
    { id: 'eu-cloud', kind: 'cloud', x: 200, y: 116, w: 184, h: 92, role: 'neutral' },
    { id: 'cloud-machine', kind: 'machine', x: 264, y: 152, w: 64, h: 44, role: 'live' },
  ],
  edges: [
    { id: 'to-site', from: 'command', to: 'own-site', means: 'moves-data', side: 'right' },
    { id: 'to-cloud', from: 'command', to: 'cloud-machine', means: 'moves-data', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Machines you add, wherever they sit' },
    { role: 'neutral', text: 'Your own site, or an EU cloud region' },
    { role: 'flow', mark: 'arrow', text: 'One setup command reaches either, or both' },
  ],
  timeline: [],
  description:
    "One setup command reaches two places: servers on the customer's own site, and a machine in an EU cloud region; either, or both.",
};
