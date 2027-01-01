/**
 * environment-cloning, row `startLater`: a copy made now waits unstarted (no memory, almost no disk), and is started
 * when someone needs it. Rows review r3: the unexplained teal disk bar under the picture is gone; the waiting state
 * is the kit's pause mark in the warn role, explained by the legend. Rows review r4 (level 2): the copy arrow is the
 * kit's creates-copy (dashed), the pause mark is 20 units, and the cards fill the height (no thin strip).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'copy-start-later',
  w: 400,
  h: 225,
  nodes: [
    { id: 'original', kind: 'card', x: 16, y: 64, w: 96, h: 96, role: 'live' },
    // Made now, not started: it waits.
    {
      id: 'waiting',
      kind: 'card',
      x: 152,
      y: 64,
      w: 96,
      h: 96,
      role: 'copy',
      children: ['paused'],
    },
    { id: 'paused', kind: 'gap', x: 188, y: 100, w: 24, h: 24, role: 'warn' },
    // Started later, when someone needs it.
    {
      id: 'started',
      kind: 'card',
      x: 288,
      y: 64,
      w: 96,
      h: 96,
      role: 'copy',
      children: ['running'],
    },
    { id: 'running', kind: 'check', x: 324, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'make', from: 'original', to: 'waiting', means: 'creates-copy' },
    // The same copy, later: a plain relation, not a second copy.
    { id: 'start', from: 'waiting', to: 'started', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'A copy made now' },
    { role: 'warn', mark: 'pause', text: 'Waits, not started yet' },
    { role: 'pass', mark: 'tick', text: 'Started when someone needs it' },
  ],
  timeline: [],
  description:
    'A copy made from the original waits unstarted, marked as waiting; later it is started and runs.',
};
