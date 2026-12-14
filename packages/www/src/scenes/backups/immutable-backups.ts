/**
 * immutable-backups, row `delayedDelete` (the page's mechanism picture): a delete request does not remove the backup;
 * it waits a window of 7 days by default (settable up to 30), and an undo inside the window keeps the backup. Only
 * after the window is it gone. Source of the figures: the row copy (pages.solutionPages.immutableBackups.rows
 * .delayedDelete, "waits 7 days by default, up to 30").
 * Rows review r3: the window is the warn role (waiting), not grey; the legend names the number.
 * Level 2 (r5): the wait is a warn bar over a neutral day axis; the gone backup is `removed`; the undo is a plain link
 * back to the backup it keeps.
 * Rows review r5: "30" was named but not drawn. The day axis now runs to day 30 on one scale (12 units a day): a tick
 * a day through the default 7-day window and one at day 30, the longest window. The red request cross is gone (a
 * request is not a failure).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

// One scale, 12 units a day: day 0 at x = 20, day 7 at x = 104, day 30 at x = 380.
const DAY = 12;
const START = 20;
const DEFAULT = 7;
const LONGEST = 30;
const ticks = [
  ...Array.from({ length: DEFAULT + 1 }, (_, d) => START + d * DAY),
  START + LONGEST * DAY,
];

export const scene: Scene = {
  id: 'immutable-backups',
  w: 400,
  h: 225,
  nodes: [
    // The backup in the store.
    {
      id: 'store',
      kind: 'store',
      x: 136,
      y: 24,
      w: 128,
      h: 64,
      role: 'neutral',
      children: ['backup'],
    },
    { id: 'backup', kind: 'row', x: 164, y: 52, count: 3, role: 'neutral' },
    // The delete waits the default window, then the backup is gone.
    { id: 'wait', kind: 'bar', x: START, y: 144, w: DEFAULT * DAY, h: 20, role: 'warn' },
    {
      id: 'gone',
      kind: 'block',
      x: START + DEFAULT * DAY + 8,
      y: 144,
      role: 'neutral',
      state: 'removed',
    },
    // The day scale, to the longest window.
    {
      id: 'days',
      kind: 'axis',
      x: START,
      y: 176,
      w: LONGEST * DAY,
      ticks,
      tick: 20,
      role: 'neutral',
    },
    // Undone inside the window: the backup stays.
    { id: 'undo', kind: 'check', x: 56, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    {
      id: 'undo-keeps',
      from: 'undo',
      to: 'store',
      means: 'links',
      points: [
        { x: 68, y: 96 },
        { x: 68, y: 56 },
        { x: 132, y: 56 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'warn', text: 'A delete waits 7 days, up to 30' },
    { role: 'neutral', line: 'struck', text: 'Gone only after the window ends' },
    { role: 'pass', mark: 'tick', text: 'Undone inside the window: the backup stays' },
  ],
  timeline: [],
  description:
    'A delete of a backup in the store waits a window of seven days, one tick per day, on a day scale that runs on to day 30, the longest window; undone inside the window, the backup stays; only after the window is it gone, struck through.',
  figures: [
    { text: '7 days', drawn: 'wait' },
    { text: '30', drawn: 'days' },
  ],
};
