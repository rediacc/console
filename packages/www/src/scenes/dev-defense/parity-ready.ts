/**
 * production-parity, row `ready`: a copy's connections to production's addresses are redirected to the copy's own
 * services, so it reads its own data and never production's. Source: packages/www/src/content/docs/en/
 * rules-of-rediacc-networking.md ("a fork, whose connections into its parent's range are redirected to the fork's
 * own services"). Rows review r3: the 12 s timing has its home on environment-cloning (forkTimeline); this row is
 * re-angled from timing to what the copy's calls reach. Rows review r4 (level 2): the call is moves-data.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'parity-ready',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'production',
      kind: 'card',
      x: 96,
      y: 24,
      w: 208,
      h: 60,
      role: 'live',
      children: ['production-app', 'production-db'],
    },
    { id: 'production-app', kind: 'block', x: 124, y: 44, role: 'live' },
    { id: 'production-db', kind: 'block', x: 256, y: 44, role: 'live' },
    // Production is never reached from the copy.
    { id: 'not-reached', kind: 'cross', x: 256, y: 88, size: 20, role: 'danger' },
    {
      id: 'copy',
      kind: 'card',
      x: 96,
      y: 140,
      w: 208,
      h: 60,
      role: 'copy',
      children: ['copy-app', 'copy-db'],
    },
    { id: 'copy-app', kind: 'block', x: 124, y: 160, role: 'copy' },
    { id: 'copy-db', kind: 'block', x: 256, y: 160, role: 'copy' },
  ],
  edges: [
    // The call heads for production's address and lands on the copy's own service.
    {
      id: 'call',
      from: 'copy-app',
      to: 'copy-db',
      means: 'moves-data',
      points: [
        { x: 134, y: 160 },
        { x: 134, y: 116 },
        { x: 266, y: 116 },
        { x: 266, y: 156 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'copy', text: "The copy, production's settings unchanged" },
    { role: 'flow', mark: 'arrow', text: 'Calls aimed at production land in the copy' },
    { role: 'danger', mark: 'cross', text: 'Production itself is never reached' },
  ],
  timeline: [],
  description:
    "Production above and its copy below: the copy's app calls toward production, the call turns back and lands on the copy's own database, and production is marked as not reached.",
};
