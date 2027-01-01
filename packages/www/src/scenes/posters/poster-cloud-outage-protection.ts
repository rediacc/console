/**
 * The video poster's strip of /cloud-outage-protection (SPSolutionVideo.astro). It draws what the page says and no more:
 * When a cloud goes down, the app is restored on another site from its backup.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-cloud-outage-protection',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'site-a',
      kind: 'cloud',
      x: 16,
      y: 16,
      w: 120,
      h: 80,
      role: 'danger',
      children: ['down'],
    },
    {
      id: 'down',
      kind: 'cross',
      x: 56,
      y: 40,
      size: 40,
      role: 'danger',
    },
    {
      id: 'store',
      kind: 'store',
      x: 172,
      y: 24,
      w: 88,
      h: 64,
      role: 'neutral',
    },
    {
      id: 'site-b',
      kind: 'cloud',
      x: 276,
      y: 16,
      w: 108,
      h: 80,
      role: 'live',
      children: ['app-b'],
    },
    {
      id: 'app-b',
      kind: 'card',
      x: 304,
      y: 44,
      w: 52,
      h: 36,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'app-b',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'When a cloud goes down, the app is restored on another site from its backup.',
};
