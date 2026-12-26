/**
 * retention-compliance, row `ruleChangeWaits`: a rule that keeps fewer snapshots does not remove the extra ones at
 * once; they wait out the same delete window as any other delete (7 days by default, pages.solutionPages
 * .immutableBackups.rows.delayedDelete), and only after it are they removed.
 * Rows review r3: "the lower time line has no labels". The picture reads left to right: the kept snapshots, the extra
 * ones waiting, and the same snapshots struck at the window's end.
 * Rows review r4 / level 2: the removed snapshots are struck grey (`removed`); the window is a neutral time axis.
 * Rows review r5: the heading now names the 7 days (the expert's rewrite), so the axis draws them: a tick at the rule
 * change and one a day to the window's end (24 units a day).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const DAY = 24;
const CHANGE = 120;
const WINDOW = 7;
const ticks = Array.from({ length: WINDOW + 1 }, (_, d) => CHANGE + d * DAY);

export const scene: Scene = {
  id: 'retention-rule-change',
  w: 400,
  h: 225,
  nodes: [
    // The delete window, waiting.
    { id: 'waits', kind: 'clock', x: 196, y: 48, size: 24, role: 'warn' },
    // Kept by the new, smaller rule.
    { id: 'kept', kind: 'row', x: 16, y: 100, count: 3, role: 'neutral' },
    // The extra ones: waiting out the delete window.
    { id: 'extra', kind: 'row', x: 168, y: 100, count: 3, role: 'warn' },
    // Removed only when the window ends.
    { id: 'removed', kind: 'row', x: 304, y: 100, count: 3, role: 'neutral', state: 'removed' },
    // Time: the rule changes at the first tick; a tick a day to the window's end.
    { id: 'time', kind: 'axis', x: 16, y: 148, w: 368, ticks, tick: 20, role: 'neutral' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Kept by the new, smaller rule' },
    { role: 'warn', text: 'Extras wait 7 days, a tick a day' },
    { role: 'neutral', line: 'struck', text: 'Removed only when the window ends' },
  ],
  timeline: [],
  description:
    'Snapshots on a time line: the ones the new rule keeps, the extra ones waiting seven days, one tick per day, from the rule change through the delete window, and the same snapshots struck only when the window ends.',
  figures: [{ text: '7 days', drawn: 'time' }],
};
