/**
 * The video poster's strip of /safe-os-testing (SPSolutionVideo.astro). It draws what the page says and no more:
 * An update is tried on a copy before the live app gets it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-safe-os-testing',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'live',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 112,
      h: 80,
      role: 'live',
    },
    {
      id: 'copy',
      kind: 'machine',
      x: 272,
      y: 16,
      w: 112,
      h: 80,
      role: 'copy',
      children: ['breaks'],
    },
    {
      id: 'breaks',
      kind: 'cross',
      x: 308,
      y: 36,
      size: 40,
      role: 'danger',
    },
    {
      id: 'update',
      kind: 'block',
      x: 188,
      y: 20,
      role: 'warn',
    },
  ],
  edges: [
    {
      id: 'clone',
      from: 'live',
      to: 'copy',
      means: 'creates-copy',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'An update is tried on a copy before the live app gets it.',
};
