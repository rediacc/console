/**
 * for-devops, row `copyServes`: of a fork's start, the copy itself is a short first lane; the long lane is the app
 * booting. Drawn as two lanes from one start line (environment-cloning's `fork` row owns the 12 s time line).
 *
 * Source: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms, mount 168 ms,
 * about 12 s until the app serves): the copy is ready in well under a second, the rest is the app's own start.
 * Rows review r3: rewritten as "A copy is ready in under a second; the rest is your app booting"; the 12 s figure
 * and its axis moved to environment-cloning (one home per claim); the dark-blue dashed bar is gone.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'devops-fork-steps',
  w: 400,
  h: 225,
  nodes: [
    // The start line both lanes begin at.
    { id: 'start', kind: 'line', x: 96, y: 48, to: [{ x: 96, y: 176 }], role: 'neutral' },
    // Lane 1: the copy, ready at once.
    { id: 'copy', kind: 'card', x: 16, y: 60, w: 64, h: 40, role: 'copy' },
    { id: 'copy-time', kind: 'bar', x: 96, y: 72, w: 24, role: 'copy' },
    { id: 'copy-ready', kind: 'check', x: 132, y: 72, role: 'pass' },
    // Lane 2: the app booting inside the copy, most of the time.
    { id: 'app', kind: 'window', x: 16, y: 124, w: 64, h: 48, role: 'neutral' },
    { id: 'boot-time', kind: 'bar', x: 96, y: 140, w: 252, role: 'flow' },
    { id: 'serving', kind: 'check', x: 360, y: 140, role: 'pass' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'copy', text: 'The copy: ready in under a second' },
    { role: 'flow', text: 'The rest: your app booting' },
    { role: 'pass', text: 'Ready' },
  ],
  timeline: [],
  description:
    'Two lanes from one start line: the copy is a short bar that is ready almost at once; the app booting is a long bar that fills the rest of the line before it is ready.',
  figures: ['under a second'],
};
