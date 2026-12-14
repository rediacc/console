/**
 * environment-cloning, row `fork`: a fork's timing. The data copy is a sliver at the start of the line, the app's own
 * start is most of it, and the copy serves at the end. Each mark has one legend entry, which carries its number (the
 * picture holds no text, operator ruling L4).
 *
 * Source of both figures: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms,
 * about 12 s until the app serves). The row copy names both (pages.solutionPages.environmentCloning.rows.fork).
 * Rows review r4 (level 2): the fork arrow is the kit's creates-copy (dashed), and both figures are drawn as bars
 * (the 64 ms copy a sliver, the 12 s start the whole line), not a blue card.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'fork-timeline',
  w: 400,
  h: 225,
  nodes: [
    // The original and its copy.
    { id: 'original', kind: 'card', x: 16, y: 48, w: 128, h: 48, role: 'live' },
    { id: 'copy', kind: 'card', x: 256, y: 48, w: 128, h: 48, role: 'copy' },
    // The time line, left to right: the data copied (64 ms), the app starting, serving (about 12 s).
    { id: 'data-copied', kind: 'bar', x: 16, y: 148, w: 4, h: 20, role: 'copy' },
    { id: 'app-start', kind: 'bar', x: 24, y: 148, w: 324, h: 20, role: 'flow' },
    { id: 'serving', kind: 'check', x: 360, y: 148, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'fork', from: 'original', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'copy', text: 'Data copied in 64 ms' },
    { role: 'flow', text: "The app's own start: most of the time" },
    { role: 'pass', text: 'Serving at about 12 s' },
  ],
  timeline: [],
  description:
    "A fork on one time line: the data copy is a thin sliver at the start, the app's own start fills most of the line, and the copy serves at the end.",
  figures: [
    { text: '64 ms', drawn: 'data-copied' },
    { text: '12 s', drawn: 'app-start' },
  ],
};
