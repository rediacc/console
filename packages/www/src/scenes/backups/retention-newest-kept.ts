/**
 * retention-compliance, row `newestKept`: ten snapshots, oldest on the left. The clean-up reaches past the rules into
 * the six oldest and deletes four of them, but keeps the two that were checked: the newest verified one and the
 * newest proven one. The four newest are kept by the rules.
 * Rows review r3: the kept-by-rule snapshots were teal (live); they are grey now, and the checks sit on the two kept.
 * Rows review r4 / level 2: the deleted ones are struck grey (`removed`), not red; a neutral time axis under the line
 * marks where the rules stop (one tick), so the picture is no thin strip on a phone.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const X = (i: number) => 16 + i * 36;
const DELETED = [0, 1, 3, 4] as const;
const CHECKED = [2, 5] as const;
const snapshots: NodeSpec[] = Array.from({ length: 10 }, (_, i): NodeSpec => {
  if ((DELETED as readonly number[]).includes(i))
    return {
      id: `snapshot-${i}`,
      kind: 'block',
      x: X(i),
      y: 100,
      role: 'neutral',
      state: 'removed',
    };
  if ((CHECKED as readonly number[]).includes(i))
    return { id: `snapshot-${i}`, kind: 'block', x: X(i), y: 100, role: 'pass', strong: true };
  return { id: `snapshot-${i}`, kind: 'block', x: X(i), y: 100, role: 'neutral' };
});
const checks: NodeSpec[] = CHECKED.map((i) => ({
  id: `check-${i}`,
  kind: 'check',
  x: X(i) - 4,
  y: 56,
  size: 24,
  role: 'pass',
}));

export const scene: Scene = {
  id: 'retention-newest-kept',
  w: 400,
  h: 225,
  nodes: [
    ...snapshots,
    ...checks,
    // Oldest to newest; the tick is where the rules stop keeping (between the sixth and the seventh).
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 148,
      w: 352,
      ticks: [X(6) - 8],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', line: 'struck', text: 'Past the rules: deleted' },
    { role: 'neutral', text: 'Kept by the rules, not checked yet' },
    { role: 'pass', text: 'Newest verified and newest proven: always kept' },
  ],
  timeline: [],
  description:
    'Ten snapshots on a time line, oldest on the left: of the six oldest, past the rules, four are struck and two are kept with a check, the newest verified one and the newest proven one; the four newest are kept by the rules.',
};
