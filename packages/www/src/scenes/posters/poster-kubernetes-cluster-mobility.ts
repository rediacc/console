/**
 * The video poster's strip of /kubernetes-cluster-mobility (SPSolutionVideo.astro). It draws what the page says and no more:
 * A running cluster is forked or moved as one set of files.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-kubernetes-cluster-mobility',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'cluster',
      kind: 'region',
      x: 16,
      y: 16,
      w: 144,
      h: 80,
      role: 'live',
      children: ['node-1', 'node-2', 'node-3'],
    },
    {
      id: 'node-1',
      kind: 'machine',
      x: 28,
      y: 36,
      w: 36,
      h: 40,
      role: 'live',
    },
    {
      id: 'node-2',
      kind: 'machine',
      x: 72,
      y: 36,
      w: 36,
      h: 40,
      role: 'live',
    },
    {
      id: 'node-3',
      kind: 'machine',
      x: 116,
      y: 36,
      w: 36,
      h: 40,
      role: 'live',
    },
    {
      id: 'moved',
      kind: 'region',
      x: 240,
      y: 16,
      w: 144,
      h: 80,
      role: 'copy',
      children: ['fork-1', 'fork-2', 'fork-3'],
    },
    {
      id: 'fork-1',
      kind: 'machine',
      x: 252,
      y: 36,
      w: 36,
      h: 40,
      role: 'copy',
    },
    {
      id: 'fork-2',
      kind: 'machine',
      x: 296,
      y: 36,
      w: 36,
      h: 40,
      role: 'copy',
    },
    {
      id: 'fork-3',
      kind: 'machine',
      x: 340,
      y: 36,
      w: 36,
      h: 40,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'fork',
      from: 'cluster',
      to: 'moved',
      means: 'creates-copy',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A running cluster is forked or moved as one set of files.',
};
