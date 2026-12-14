/**
 * retention-compliance, row `ruleChangeWaits`: a rule that keeps fewer snapshots does not remove the extra ones at
 * once; they wait out the same delete window as any other delete, and only after it are they removed.
 * Rows review r3: "the lower time line has no labels". The picture is one line now, read left to right: the kept
 * snapshots, the extra ones waiting at the start of the window, the window itself (amber, waiting), and the same
 * snapshots struck at its end. Each part has its legend entry.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'retention-rule-change',
  w: 400,
  h: 225,
  nodes: [
    // Kept by the new, smaller rule.
    { id: 'kept', kind: 'row', x: 16, y: 104, count: 3, role: 'neutral' },
    // The extra ones: waiting out the delete window.
    { id: 'extra', kind: 'row', x: 112, y: 104, count: 3, role: 'warn' },
    {
      id: 'window',
      kind: 'axis',
      x: 196,
      y: 104,
      w: 96,
      ticks: [196, 292],
      tick: 20,
      role: 'warn',
    },
    // Removed only when the window ends.
    { id: 'removed', kind: 'row', x: 300, y: 104, count: 3, role: 'danger', line: 'struck' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Kept by the new, smaller rule' },
    { role: 'warn', text: 'The extra ones wait the delete window' },
    { role: 'danger', line: 'struck', text: 'Removed only when the window ends' },
  ],
  timeline: [],
  description:
    'One line of snapshots: the ones the new rule keeps, then the extra ones waiting at the start of the delete window, the window, and the same snapshots removed only at its end.',
};
