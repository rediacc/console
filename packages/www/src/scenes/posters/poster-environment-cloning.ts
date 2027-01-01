/**
 * The video poster's strip of /environment-cloning (SPSolutionVideo.astro). It draws what the page says and no more:
 * One command makes running copies of production.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-environment-cloning',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'prod',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 112,
      h: 80,
      role: 'live',
    },
    {
      id: 'copy-1',
      kind: 'machine',
      x: 248,
      y: 16,
      w: 56,
      h: 36,
      role: 'copy',
    },
    {
      id: 'copy-2',
      kind: 'machine',
      x: 328,
      y: 16,
      w: 56,
      h: 36,
      role: 'copy',
    },
    {
      id: 'copy-3',
      kind: 'machine',
      x: 248,
      y: 60,
      w: 56,
      h: 36,
      role: 'copy',
    },
    {
      id: 'copy-4',
      kind: 'machine',
      x: 328,
      y: 60,
      w: 56,
      h: 36,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'clone-1',
      from: 'prod',
      to: 'copy-1',
      means: 'creates-copy',
      side: 'right',
    },
    {
      id: 'clone-3',
      from: 'prod',
      to: 'copy-3',
      means: 'creates-copy',
      side: 'right',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'One command makes running copies of production.',
};
