/**
 * The video poster's strip of /encryption (SPSolutionVideo.astro). It draws what the page says and no more:
 * The key is kept in the customer's config and locks the repository; Rediacc servers hold no key.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-encryption',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'config',
      kind: 'card',
      x: 16,
      y: 16,
      w: 104,
      h: 80,
      role: 'neutral',
      children: ['key'],
    },
    {
      id: 'key',
      kind: 'key',
      x: 44,
      y: 32,
      size: 48,
      role: 'secret',
    },
    {
      id: 'volume',
      kind: 'card',
      x: 164,
      y: 16,
      w: 104,
      h: 80,
      role: 'live',
      children: ['lock'],
    },
    {
      id: 'lock',
      kind: 'lock',
      x: 192,
      y: 32,
      size: 48,
      role: 'secret',
    },
    {
      id: 'vendor',
      kind: 'cloud',
      x: 300,
      y: 20,
      w: 84,
      h: 72,
      role: 'neutral',
      children: ['no-key'],
    },
    {
      id: 'no-key',
      kind: 'empty',
      x: 328,
      y: 48,
      w: 28,
      h: 28,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
  ],
  edges: [
    {
      id: 'unlocks',
      from: 'config',
      to: 'volume',
      means: 'links',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'The key is kept in your config and locks the repository; Rediacc servers hold no key.',
};
