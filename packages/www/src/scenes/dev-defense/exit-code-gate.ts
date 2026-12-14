/**
 * integrations, row `health`: the health check on the copy fails (a nonzero exit code) and the job's next steps do
 * not run. Rows review r4: arrows ran on past the stop, the next steps were empty boxes with a dash, and the row
 * looked like `cleanup` (a row of steps). Now the job is one frame with its steps top to bottom: the failed check
 * on the copy, a denied flow that stops short, and two steps marked not run.
 * VK7 (round-6 review): the later steps are `skipped` (the kit draws only the not-run slot for those), and the red
 * stop is gone: a denied flow means a refused attempt and ends on the no-access slot, which a halted job is not.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'exit-code-gate',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'job',
      kind: 'region',
      x: 96,
      y: 16,
      w: 208,
      h: 192,
      role: 'neutral',
      children: ['health', 'failed', 'next-a', 'next-b'],
    },
    // Step 1: the health check on the copy, which fails.
    {
      id: 'health',
      kind: 'card',
      x: 120,
      y: 32,
      w: 160,
      h: 56,
      role: 'copy',
      children: ['failed'],
    },
    { id: 'failed', kind: 'cross', x: 188, y: 48, size: 24, role: 'danger' },
    // The steps after it: never run.
    {
      id: 'next-a',
      kind: 'empty',
      x: 120,
      y: 124,
      w: 160,
      h: 32,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
      skipped: true,
    },
    {
      id: 'next-b',
      kind: 'empty',
      x: 120,
      y: 168,
      w: 160,
      h: 32,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
      skipped: true,
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'The check on the copy fails: nonzero exit' },
    { role: 'neutral', empty: 'not-run', text: 'The next steps do not run' },
    { role: 'neutral', text: 'The pipeline job' },
  ],
  timeline: [],
  description:
    "A pipeline job's steps top to bottom: the health check on the copy fails, and the next two steps are marked as not run.",
};
