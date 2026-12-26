/**
 * backup-verification, row `checkCadence`: after every run a few random pieces of the snapshot are checked against
 * the fingerprints saved at backup time; once a day one repository is checked in full, the others waiting their turn.
 * Rows review r3: "muddy: fewer shapes, one before/after". Two lanes: one snapshot with its few spot-checked pieces,
 * and three repositories with today's one checked in full.
 * Rows review r4 (sonnet: "boxes in two colours with no clear story"; blue was the random pieces here, the arrow
 * elsewhere): one colour means checked. The spot-checked pieces carry a check mark, today's repository is green, the
 * others wait (amber outline), joined in the order they take their turn.
 * Rows review r5: "no run boundaries" and "which are random?" (sonnet), marks at 8 to 10 px. Each run is its own
 * box of five pieces, and the checked pieces sit at different places in each run (random); the checked ones are
 * green without a separate tick above them.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// Two runs, five pieces each; the randomly picked pieces differ from run to run.
const RUNS = [
  { x: 16, picked: [1, 3] },
  { x: 216, picked: [0, 4] },
];
const runs: NodeSpec[] = RUNS.flatMap(({ x, picked }, r): NodeSpec[] => [
  {
    id: `run-${r}`,
    kind: 'card',
    x,
    y: 20,
    w: 168,
    h: 60,
    role: 'neutral',
    children: Array.from({ length: 5 }, (_, i) => `run-${r}-piece-${i}`),
  },
  ...Array.from(
    { length: 5 },
    (_, i): NodeSpec => ({
      id: `run-${r}-piece-${i}`,
      kind: 'block',
      x: x + 20 + i * 28,
      y: 40,
      role: picked.includes(i) ? 'pass' : 'neutral',
      strong: picked.includes(i),
    })
  ),
]);

const repo = (i: number, today: boolean): NodeSpec[] => [
  {
    id: `repo-${i}`,
    kind: 'card',
    x: 16 + i * 128,
    y: 120,
    w: 104,
    h: 64,
    role: today ? 'pass' : 'warn',
    children: [`repo-${i}-pieces`],
  },
  {
    id: `repo-${i}-pieces`,
    kind: 'row',
    x: 32 + i * 128,
    y: 140,
    count: 3,
    role: today ? 'pass' : 'neutral',
  },
];

export const scene: Scene = {
  id: 'backup-check-cadence',
  w: 400,
  h: 225,
  nodes: [...runs, ...repo(0, true), ...repo(1, false), ...repo(2, false)],
  edges: [
    { id: 'next-1', from: 'repo-0', to: 'repo-1', means: 'links' },
    { id: 'next-2', from: 'repo-1', to: 'repo-2', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'One box per run, its pieces inside' },
    { role: 'pass', text: 'Checked: random pieces, one repository a day' },
    { role: 'warn', text: 'The other repositories wait their turn' },
  ],
  timeline: [],
  description:
    'Above, two backup runs, each a box of five pieces with two pieces picked at random and checked, at different places in each run; below, three repositories, today one of them checked in full and the next two waiting their turn.',
};
