/**
 * retention-compliance, row `previewFirst` (the page's mechanism picture): one row of snapshots per rule (recent,
 * daily, weekly, monthly, yearly), each keeping its own count; the snapshots past a rule are struck, and the preview
 * lists exactly those before the clean-up runs.
 * Rows review r3: the kept snapshots were teal (live); they are grey now, and the preview is the warn role (pending).
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// Kept per rule, recent to yearly; each row's next snapshot is past its rule.
const KEPT = [6, 5, 4, 3, 2];
const rows: NodeSpec[] = KEPT.flatMap((n, i): NodeSpec[] => [
  { id: `kept-${i}`, kind: 'row', x: 16, y: 36 + i * 32, count: n, role: 'neutral' },
  {
    id: `past-${i}`,
    kind: 'block',
    x: 16 + n * 28,
    y: 36 + i * 32,
    role: 'danger',
    line: 'struck',
  },
]);
const listed: NodeSpec[] = KEPT.map((_, i) => ({
  id: `listed-${i}`,
  kind: 'block',
  x: 300,
  y: 36 + i * 32,
  role: 'danger',
  line: 'struck',
}));

export const scene: Scene = {
  id: 'retention-compliance',
  w: 400,
  h: 225,
  nodes: [
    ...rows,
    // The preview: the struck snapshots, listed before the clean-up runs.
    {
      id: 'preview',
      kind: 'card',
      x: 272,
      y: 20,
      w: 76,
      h: 184,
      role: 'warn',
      children: listed.map((n) => n.id),
    },
    ...listed,
  ],
  edges: [{ id: 'list', from: 'past-2', to: 'preview', role: 'warn', side: 'right' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'One row per rule, recent to yearly' },
    { role: 'danger', line: 'struck', text: 'Past the rule: the clean-up drops it' },
    { role: 'warn', text: 'The preview lists them before it runs' },
  ],
  timeline: [],
  description:
    'Five rows of snapshots, one per rule from recent to yearly; the snapshot past each rule is struck, and a preview beside them lists those struck ones before the clean-up runs.',
};
