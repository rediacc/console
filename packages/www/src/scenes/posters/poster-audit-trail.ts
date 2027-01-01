/**
 * The video poster's strip of /audit-trail (SPSolutionVideo.astro). It draws what the page says and no more:
 * Every change is a line in a chained log; an edited line shows up when the chain is checked.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-audit-trail',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'line-1',
      kind: 'block',
      x: 28,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-2',
      kind: 'block',
      x: 56,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-3',
      kind: 'block',
      x: 84,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-4',
      kind: 'block',
      x: 112,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-5',
      kind: 'block',
      x: 140,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-6',
      kind: 'block',
      x: 168,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-7',
      kind: 'block',
      x: 196,
      y: 60,
      role: 'danger',
    },
    {
      id: 'line-8',
      kind: 'block',
      x: 224,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-9',
      kind: 'block',
      x: 252,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-10',
      kind: 'block',
      x: 280,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-11',
      kind: 'block',
      x: 308,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'line-12',
      kind: 'block',
      x: 336,
      y: 60,
      role: 'neutral',
    },
    {
      id: 'chain',
      kind: 'line',
      x: 16,
      y: 92,
      role: 'neutral',
      to: [
        {
          x: 384,
          y: 92,
        },
      ],
    },
    {
      id: 'edited',
      kind: 'cross',
      x: 192,
      y: 16,
      size: 36,
      role: 'danger',
    },
  ],
  edges: [],
  labels: [],
  legend: [],
  timeline: [],
  description:
    'Every change is a line in a chained log; an edited line shows up when the chain is checked.',
};
