/**
 * backup-verification, row `checkCadence`: after every run a few random pieces of the snapshot are checked against
 * the fingerprints saved at backup time; once a day one repository is checked in full, the others waiting their turn.
 * Rows review r3: "muddy: fewer shapes, one before/after". The three lanes (clock, person, test restore) are now two:
 * one snapshot with its few spot-checked pieces, and three repositories with today's one checked in full.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const SPOT = [2, 6];
const pieces: NodeSpec[] = Array.from({ length: 10 }, (_, i) => ({
  id: `piece-${i}`,
  kind: 'block',
  x: 48 + i * 28,
  y: 40,
  role: SPOT.includes(i) ? 'flow' : 'neutral',
  strong: SPOT.includes(i),
}));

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
  nodes: [...pieces, ...repo(0, true), ...repo(1, false), ...repo(2, false)],
  edges: [
    { id: 'next-1', from: 'repo-0', to: 'repo-1', role: 'neutral' },
    { id: 'next-2', from: 'repo-1', to: 'repo-2', role: 'neutral' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'After each run: a few random pieces' },
    { role: 'pass', text: 'Daily: one repository checked in full' },
    { role: 'warn', text: 'The others wait their turn' },
  ],
  timeline: [],
  description:
    'Above, one snapshot with two random pieces checked after the run; below, three repositories, today one of them checked in full and the next two waiting their turn.',
};
