/**
 * The video poster's strip of / (SPSolutionVideo.astro). It draws what the page says and no more:
 * An app that is down for a day, and running again after it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-home',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'up',
      kind: 'bar',
      x: 16,
      y: 56,
      w: 112,
      h: 20,
      role: 'live',
    },
    {
      id: 'down',
      kind: 'bar',
      x: 136,
      y: 56,
      w: 128,
      h: 20,
      role: 'danger',
    },
    {
      id: 'again',
      kind: 'bar',
      x: 272,
      y: 56,
      w: 112,
      h: 20,
      role: 'live',
    },
    {
      id: 'day',
      kind: 'clock',
      x: 180,
      y: 16,
      size: 40,
      role: 'warn',
    },
    {
      id: 'days',
      kind: 'axis',
      x: 16,
      y: 76,
      w: 368,
      ticks: [16, 136, 264, 384],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [],
  timeline: [],
  description: 'An app that is down for a day, and running again after it.',
};
