/**
 * retention-compliance, row `previewFirst` (the page's mechanism picture): one row of snapshots per rule (recent,
 * daily, weekly, monthly, yearly), each keeping its own count; the snapshot past each rule is listed by the preview
 * before the clean-up runs.
 * Rows review r3: the kept snapshots were teal (live); they are grey now.
 * Rows review r4 / level 2: routine deletion is struck grey (`removed`), not red.
 * Rows review r5: "struck = removed, but the claim is a preview". Nothing is removed yet, so nothing is struck: the
 * snapshot past each rule is a warn outline (it will be dropped), the preview lists those five, and the clean-up
 * itself is the kit's "not run" mark (it has not run yet). Struck grey stays the look of a removed snapshot
 * (retention-newest-kept, retention-rule-change).
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// Kept per rule, recent to yearly; each row's next snapshot is past its rule.
const KEPT = [6, 5, 4, 3, 2] as const;
const Y = (i: number) => 24 + i * 36;
const rows: NodeSpec[] = KEPT.flatMap((n, i): NodeSpec[] => [
  { id: `kept-${i}`, kind: 'row', x: 16, y: Y(i), count: n, role: 'neutral' },
  { id: `past-${i}`, kind: 'block', x: 16 + n * 28, y: Y(i), role: 'warn' },
]);
const listed: NodeSpec[] = KEPT.map((_, i) => ({
  id: `listed-${i}`,
  kind: 'block',
  x: 260,
  y: Y(i),
  role: 'warn',
}));

export const scene: Scene = {
  id: 'retention-compliance',
  w: 400,
  h: 225,
  nodes: [
    ...rows,
    // The preview: the snapshots past the rules, listed before the clean-up runs.
    {
      id: 'preview',
      kind: 'card',
      x: 240,
      y: 16,
      w: 60,
      h: 180,
      role: 'neutral',
      children: listed.map((n) => n.id),
    },
    ...listed,
    // The clean-up: not run yet.
    {
      id: 'clean-up',
      kind: 'empty',
      x: 340,
      y: 92,
      w: 28,
      h: 28,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
    },
  ],
  edges: [
    { id: 'list', from: 'past-2', to: 'preview', means: 'links', side: 'right' },
    { id: 'then', from: 'preview', to: 'clean-up', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Kept: one row per rule, recent to yearly' },
    { role: 'warn', text: 'Past its rule: the preview lists it' },
    { role: 'neutral', empty: 'not-run', text: 'The clean-up has not run yet' },
  ],
  timeline: [],
  description:
    'Five rows of snapshots, one per rule from recent to yearly; the snapshot past each rule is outlined as one the clean-up would drop, a preview beside them lists those five, and the clean-up itself has not run yet.',
};
