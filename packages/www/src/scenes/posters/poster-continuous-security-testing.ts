/**
 * The video poster's strip of /continuous-security-testing (SPSolutionVideo.astro). It draws what the page says and no more:
 * When an advisory lands, every running app is checked against it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-continuous-security-testing',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'advisory',
      kind: 'card',
      x: 16,
      y: 28,
      w: 88,
      h: 56,
      role: 'neutral',
    },
    {
      id: 'app-1',
      kind: 'card',
      x: 232,
      y: 16,
      w: 96,
      h: 20,
      role: 'live',
    },
    {
      id: 'ok-1',
      kind: 'badge',
      x: 344,
      y: 16,
      size: 20,
      role: 'pass',
      mark: 'check',
    },
    {
      id: 'app-2',
      kind: 'card',
      x: 232,
      y: 44,
      w: 96,
      h: 20,
      role: 'live',
    },
    {
      id: 'hit-2',
      kind: 'badge',
      x: 344,
      y: 44,
      size: 20,
      role: 'danger',
      mark: 'cross',
    },
    {
      id: 'app-3',
      kind: 'card',
      x: 232,
      y: 72,
      w: 96,
      h: 20,
      role: 'live',
    },
    {
      id: 'ok-3',
      kind: 'badge',
      x: 344,
      y: 72,
      size: 20,
      role: 'pass',
      mark: 'check',
    },
  ],
  edges: [
    {
      id: 'to-1',
      from: 'advisory',
      to: 'app-1',
      means: 'notifies',
      side: 'right',
    },
    {
      id: 'to-2',
      from: 'advisory',
      to: 'app-2',
      means: 'notifies',
      side: 'right',
    },
    {
      id: 'to-3',
      from: 'advisory',
      to: 'app-3',
      means: 'notifies',
      side: 'right',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'When an advisory lands, every running app is checked against it.',
};
