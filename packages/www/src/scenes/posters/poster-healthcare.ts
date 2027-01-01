/**
 * The video poster's strip of /healthcare (SPSolutionVideo.astro). It draws what the page says and no more:
 * Each clinical system is locked with its own key, and its backup can be restored.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-healthcare',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'system-1',
      kind: 'card',
      x: 16,
      y: 16,
      w: 72,
      h: 80,
      role: 'live',
      children: ['lock-1'],
    },
    {
      id: 'lock-1',
      kind: 'lock',
      x: 36,
      y: 36,
      size: 32,
      role: 'secret',
    },
    {
      id: 'system-2',
      kind: 'card',
      x: 100,
      y: 16,
      w: 72,
      h: 80,
      role: 'live',
      children: ['lock-2'],
    },
    {
      id: 'lock-2',
      kind: 'lock',
      x: 120,
      y: 36,
      size: 32,
      role: 'secret',
    },
    {
      id: 'system-3',
      kind: 'card',
      x: 184,
      y: 16,
      w: 72,
      h: 80,
      role: 'copy',
      children: ['lock-3'],
    },
    {
      id: 'lock-3',
      kind: 'lock',
      x: 204,
      y: 36,
      size: 32,
      role: 'secret',
    },
    {
      id: 'store',
      kind: 'store',
      x: 304,
      y: 24,
      w: 80,
      h: 64,
      role: 'neutral',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'system-3',
      means: 'restores',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'Each clinical system is locked with its own key, and its backup can be restored.',
};
