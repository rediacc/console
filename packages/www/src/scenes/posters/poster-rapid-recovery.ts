/**
 * The video poster's strip of /rapid-recovery (SPSolutionVideo.astro). It draws what the page says and no more:
 * A snapshot from before the attack is picked and restored as a new copy.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-rapid-recovery',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 68,
      w: 232,
      ticks: [28, 84, 140, 196],
      tick: 20,
      role: 'neutral',
    },
    {
      id: 'snap-1',
      kind: 'block',
      x: 20,
      y: 36,
      role: 'neutral',
    },
    {
      id: 'snap-2',
      kind: 'block',
      x: 76,
      y: 36,
      role: 'neutral',
    },
    {
      id: 'snap-3',
      kind: 'block',
      x: 132,
      y: 36,
      role: 'neutral',
    },
    {
      id: 'attack',
      kind: 'cross',
      x: 180,
      y: 28,
      size: 32,
      role: 'danger',
    },
    {
      id: 'restored',
      kind: 'machine',
      x: 288,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'snap-3',
      to: 'restored',
      means: 'restores',
      points: [
        {
          x: 140,
          y: 36,
        },
        {
          x: 140,
          y: 20,
        },
        {
          x: 268,
          y: 20,
        },
        {
          x: 268,
          y: 56,
        },
        {
          x: 288,
          y: 56,
        },
      ],
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A snapshot from before the attack is picked and restored as a new copy.',
};
