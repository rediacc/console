/**
 * environment-cloning, row `startLater`: a copy made now waits unstarted (no memory, almost no disk), and is started
 * when someone needs it. Rows review r3: the unexplained teal disk bar under the picture is gone; the waiting state
 * is the kit's pause mark in the warn role, explained by the legend.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'copy-start-later',
  w: 400,
  h: 225,
  nodes: [
    { id: 'original', kind: 'card', x: 16, y: 80, w: 96, h: 64, role: 'live' },
    // Made now, not started: it waits.
    { id: 'waiting', kind: 'card', x: 152, y: 80, w: 96, h: 64, role: 'copy' },
    { id: 'paused', kind: 'gap', x: 188, y: 104, role: 'warn' },
    // Started later, when someone needs it.
    { id: 'started', kind: 'card', x: 288, y: 80, w: 96, h: 64, role: 'copy' },
    { id: 'running', kind: 'check', x: 324, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'make', from: 'original', to: 'waiting', role: 'copy' },
    { id: 'start', from: 'waiting', to: 'started', role: 'neutral' },
  ],
  labels: [],
  legend: [
    { role: 'copy', text: 'A copy made now' },
    { role: 'warn', text: 'Not started: no memory, almost no disk' },
    { role: 'pass', text: 'Started when someone needs it' },
  ],
  timeline: [],
  description:
    'A copy made from the original waits unstarted, marked as paused; later it is started and runs.',
};
