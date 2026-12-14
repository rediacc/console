/**
 * retention-compliance, row `ruleChangeWaits`: a rule that keeps fewer snapshots does not remove the extra ones at
 * once; they wait out the same delete window as any other delete, and only after it are they removed.
 * Rows review r3: "the lower time line has no labels". The picture reads left to right: the kept snapshots, the extra
 * ones waiting, and the same snapshots struck at the window's end.
 * Rows review r4 / level 2: "a thin strip on a phone", and the strike was red. The removed snapshots are struck grey
 * (`removed`); the window is a neutral time axis under the line (the rule change at its first tick, the window's end
 * at its second), with the waiting clock above it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'retention-rule-change',
  w: 400,
  h: 225,
  nodes: [
    // The delete window, waiting.
    { id: 'waits', kind: 'clock', x: 228, y: 48, size: 24, role: 'warn' },
    // Kept by the new, smaller rule.
    { id: 'kept', kind: 'row', x: 16, y: 100, count: 3, role: 'neutral' },
    // The extra ones: waiting out the delete window.
    { id: 'extra', kind: 'row', x: 112, y: 100, count: 3, role: 'warn' },
    // Removed only when the window ends.
    { id: 'removed', kind: 'row', x: 300, y: 100, count: 3, role: 'neutral', state: 'removed' },
    // Time: the rule changes at the first tick, the window ends at the second.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 148,
      w: 368,
      ticks: [112, 296],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Kept by the new, smaller rule' },
    { role: 'warn', text: 'The extra ones wait the delete window' },
    { role: 'neutral', line: 'struck', text: 'Removed only when the window ends' },
  ],
  timeline: [],
  description:
    'Snapshots on a time line: the ones the new rule keeps, the extra ones waiting from the rule change through the delete window, and the same snapshots struck only when the window ends.',
};
