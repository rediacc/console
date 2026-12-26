/**
 * environment-cloning, row `fork`: a fork's timing. The data copy is a sliver at the start of the line, the app's own
 * start is most of it, and the copy serves at the end. Each mark has one legend entry, which carries its number (the
 * picture holds no text, operator ruling L4).
 *
 * Source of both figures: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms,
 * about 12 s until the app serves). The row copy names both (pages.solutionPages.environmentCloning.rows.fork).
 * Rows review r4 (level 2): the fork arrow is the kit's creates-copy (dashed), and both figures are drawn as bars
 * (the 64 ms copy a sliver, the 12 s start the whole line), not a blue card. Rows review r5: the 64 ms sliver was
 * purple, which is a copy's colour, used for motion; the line is now a time axis with two ticks (the data copied at
 * 64 ms, a hair after the start, and about 12 s at the end), and the one blue bar is the app's own start between them.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'fork-timeline',
  w: 400,
  h: 225,
  nodes: [
    // The original and its copy.
    { id: 'original', kind: 'card', x: 16, y: 40, w: 128, h: 48, role: 'live' },
    { id: 'copy', kind: 'card', x: 256, y: 40, w: 128, h: 48, role: 'copy' },
    // The time line from the copy command: a tick when the data is copied (64 ms), a tick at about 12 s.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 128,
      w: 332,
      ticks: [20, 348],
      tick: 20,
      role: 'neutral',
    },
    { id: 'app-start', kind: 'bar', x: 20, y: 164, w: 328, h: 20, role: 'flow' },
    { id: 'serving', kind: 'check', x: 360, y: 164, size: 20, role: 'pass' },
  ],
  edges: [{ id: 'fork', from: 'original', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'First tick: data copied in 64 ms' },
    { role: 'flow', text: "The app's own start, to about 12 s" },
    { role: 'pass', mark: 'tick', text: 'Then the copy serves' },
  ],
  timeline: [],
  description:
    "A fork on one time axis: the first tick, a hair after the start, is the data copied; the app's own start fills the line to the second tick at about 12 s, and the copy serves at the end.",
  figures: [
    { text: '64 ms', drawn: 'time' },
    { text: '12 s', drawn: 'app-start' },
  ],
};
