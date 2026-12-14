/**
 * immutable-backups, row `delayedDelete` (the page's mechanism picture): a delete request does not remove the backup;
 * it waits a window of 7 days, one tick per day, and an undo inside the window keeps the backup. Only after the
 * window is it gone. Source of the figure: the row copy (pages.solutionPages.immutableBackups.rows.delayedDelete,
 * "waits 7 days by default, up to 30").
 * Rows review r3: the window is the warn role (waiting), not grey; the legend names the number.
 * Level 2 (r5): the wait is a warn bar 7 days long over a neutral day axis (the figure is drawn by the axis's eight
 * ticks); the gone backup is `removed`; the undo is a plain link back to the backup it keeps.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

// One tick per day: day 0 at x = 64, day 7 at x = 344.
const DAY = 40;
const START = 64;
const ticks = Array.from({ length: 8 }, (_, d) => START + d * DAY);

export const scene: Scene = {
  id: 'immutable-backups',
  w: 400,
  h: 225,
  nodes: [
    // The backup in the store.
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 24,
      w: 128,
      h: 64,
      role: 'neutral',
      children: ['backup'],
    },
    { id: 'backup', kind: 'row', x: 40, y: 52, count: 3, role: 'neutral' },
    // The delete request, then the window it waits (a day per tick), then gone.
    { id: 'request', kind: 'cross', x: 24, y: 148, size: 20, role: 'danger' },
    { id: 'wait', kind: 'bar', x: START, y: 148, w: 7 * DAY, h: 20, role: 'warn' },
    { id: 'days', kind: 'axis', x: START, y: 176, w: 7 * DAY, ticks, tick: 20, role: 'neutral' },
    { id: 'gone', kind: 'block', x: 360, y: 148, role: 'neutral', state: 'removed' },
    // Undone inside the window: the backup stays.
    { id: 'undo', kind: 'check', x: 176, y: 116, size: 24, role: 'pass' },
  ],
  edges: [
    {
      id: 'undo-keeps',
      from: 'undo',
      to: 'store',
      means: 'links',
      points: [
        { x: 188, y: 112 },
        { x: 188, y: 56 },
        { x: 148, y: 56 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'A delete request' },
    { role: 'warn', text: 'It waits 7 days, one tick a day' },
    { role: 'pass', text: 'Undone inside the window: the backup stays' },
  ],
  timeline: [],
  description:
    'A delete request for a backup in the store waits a window of seven days, one tick per day; undone inside the window, the backup stays; only after the window is it gone, struck through.',
  figures: [{ text: '7 days', drawn: 'days' }],
};
