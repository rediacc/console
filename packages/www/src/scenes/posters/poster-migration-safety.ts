/**
 * The video poster's strip of /migration-safety (SPSolutionVideo.astro). It draws what the page says and no more:
 * The app moves as encrypted blocks, and the source is kept until the target runs.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-migration-safety',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'source',
      kind: 'machine',
      x: 16,
      y: 16,
      w: 96,
      h: 80,
      role: 'live',
    },
    {
      id: 'sealed-1',
      kind: 'block',
      x: 148,
      y: 44,
      role: 'secret',
    },
    {
      id: 'sealed-2',
      kind: 'block',
      x: 176,
      y: 44,
      role: 'secret',
    },
    {
      id: 'sealed-3',
      kind: 'block',
      x: 204,
      y: 44,
      role: 'secret',
    },
    {
      id: 'sealed-4',
      kind: 'block',
      x: 232,
      y: 44,
      role: 'secret',
    },
    {
      id: 'target',
      kind: 'machine',
      x: 288,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
      children: ['runs'],
    },
    {
      id: 'runs',
      kind: 'check',
      x: 320,
      y: 40,
      size: 32,
      role: 'pass',
    },
  ],
  edges: [
    {
      id: 'move',
      from: 'sealed-4',
      to: 'target',
      means: 'moves-data',
    },
    {
      id: 'leave',
      from: 'source',
      to: 'sealed-1',
      means: 'moves-data',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'The app moves as encrypted blocks, and the source is kept until the target runs.',
};
