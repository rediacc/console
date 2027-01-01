/**
 * The video poster's strip of /data-sovereignty (SPSolutionVideo.astro). It draws what the page says and no more:
 * The keys and the servers are on the customer's side; an outside cloud cannot open the data.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-data-sovereignty',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'yours',
      kind: 'region',
      x: 16,
      y: 16,
      w: 232,
      h: 80,
      role: 'neutral',
      children: ['server', 'key'],
    },
    {
      id: 'server',
      kind: 'machine',
      x: 132,
      y: 28,
      w: 96,
      h: 56,
      role: 'live',
    },
    {
      id: 'key',
      kind: 'key',
      x: 48,
      y: 36,
      size: 40,
      role: 'secret',
    },
    {
      id: 'outside',
      kind: 'cloud',
      x: 300,
      y: 20,
      w: 84,
      h: 72,
      role: 'neutral',
    },
  ],
  edges: [
    {
      id: 'refused',
      from: 'outside',
      to: 'server',
      means: 'denied',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The keys and the servers are on your side; an outside cloud cannot open the data.',
};
