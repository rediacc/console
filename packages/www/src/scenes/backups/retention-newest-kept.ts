/**
 * retention-compliance, row `newestKept`: ten snapshots, oldest on the left. The clean-up reaches past the rules into
 * the six oldest and deletes four of them, but keeps the two that were checked: the newest verified one and the
 * newest proven one. The four newest are kept by the rules.
 * Rows review r3: the kept-by-rule snapshots were teal (live); they are grey now, and the checks sit on the two kept.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const X = (i: number) => 16 + i * 36;
const DELETED = [0, 1, 3, 4];
const CHECKED = [2, 5];
const snapshots: NodeSpec[] = Array.from({ length: 10 }, (_, i): NodeSpec => {
  if (DELETED.includes(i))
    return { id: `snapshot-${i}`, kind: 'block', x: X(i), y: 112, role: 'danger', line: 'struck' };
  if (CHECKED.includes(i))
    return { id: `snapshot-${i}`, kind: 'block', x: X(i), y: 112, role: 'pass', strong: true };
  return { id: `snapshot-${i}`, kind: 'block', x: X(i), y: 112, role: 'neutral' };
});
const checks: NodeSpec[] = CHECKED.map((i) => ({
  id: `check-${i}`,
  kind: 'check',
  x: X(i),
  y: 80,
  size: 20,
  role: 'pass',
}));

export const scene: Scene = {
  id: 'retention-newest-kept',
  w: 400,
  h: 225,
  nodes: [...snapshots, ...checks],
  edges: [],
  labels: [],
  legend: [
    { role: 'danger', line: 'struck', text: 'Past the rules: deleted' },
    { role: 'neutral', text: 'Kept by the rules, not checked yet' },
    { role: 'pass', text: 'Newest verified and newest proven: always kept' },
  ],
  timeline: [],
  description:
    'Ten snapshots on a line: of the six oldest, past the rules, four are struck and two are kept with a check, the newest verified one and the newest proven one; the four newest are kept by the rules.',
};
