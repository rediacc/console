/**
 * The video poster's strip of /integrations (SPSolutionVideo.astro). It draws what the page says and no more:
 * A pipeline job forks production and runs its steps against the fork.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-integrations',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'prod',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 96,
      h: 80,
      role: 'live',
    },
    {
      id: 'fork',
      kind: 'machine',
      x: 156,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
    },
    {
      id: 'step-1',
      kind: 'block',
      x: 284,
      y: 44,
      role: 'flow',
    },
    {
      id: 'step-2',
      kind: 'block',
      x: 312,
      y: 44,
      role: 'flow',
    },
    {
      id: 'step-3',
      kind: 'block',
      x: 340,
      y: 44,
      role: 'flow',
    },
    {
      id: 'green',
      kind: 'check',
      x: 360,
      y: 16,
      size: 24,
      role: 'pass',
    },
  ],
  edges: [
    {
      id: 'fork-it',
      from: 'prod',
      to: 'fork',
      means: 'creates-copy',
    },
    {
      id: 'run',
      from: 'fork',
      to: 'step-1',
      means: 'links',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A pipeline job forks production and runs its steps against the fork.',
};
