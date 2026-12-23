/**
 * The video poster's strip of /immutable-backups (SPSolutionVideo.astro). It draws what the page says and no more:
 * A hacked server cannot delete the backups.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-immutable-backups',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'hacked',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 104,
      h: 80,
      role: 'danger',
      children: ['breach'],
    },
    {
      id: 'breach',
      kind: 'cross',
      x: 48,
      y: 36,
      size: 40,
      role: 'danger',
    },
    {
      id: 'store',
      kind: 'store',
      x: 240,
      y: 16,
      w: 144,
      h: 80,
      role: 'neutral',
      children: ['sealed'],
    },
    {
      id: 'sealed',
      kind: 'lock',
      x: 292,
      y: 44,
      size: 40,
      role: 'secret',
    },
  ],
  edges: [
    {
      id: 'delete',
      from: 'hacked',
      to: 'store',
      means: 'denied',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A hacked server cannot delete the backups.',
};
