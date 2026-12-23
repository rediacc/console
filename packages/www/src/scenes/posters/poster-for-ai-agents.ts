/**
 * The video poster's strip of /for-ai-agents (SPSolutionVideo.astro). It draws what the page says and no more:
 * An agent works on a copy; a change to production is refused until a person decides.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-for-ai-agents',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'copy',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
      children: ['fixed'],
    },
    {
      id: 'fixed',
      kind: 'check',
      x: 48,
      y: 40,
      size: 32,
      role: 'pass',
    },
    {
      id: 'agent',
      kind: 'window',
      x: 160,
      y: 24,
      w: 80,
      h: 64,
      role: 'neutral',
    },
    {
      id: 'prod',
      kind: 'machine',
      x: 288,
      y: 16,
      w: 96,
      h: 80,
      role: 'live',
    },
  ],
  edges: [
    {
      id: 'works',
      from: 'agent',
      to: 'copy',
      means: 'moves-data',
    },
    {
      id: 'held',
      from: 'agent',
      to: 'prod',
      means: 'denied',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'An agent works on a copy; a change to production is refused until a person decides.',
};
