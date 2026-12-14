/**
 * integrations, row `health`: the health check on the copy fails (a nonzero exit code) and the job's next steps do
 * not run. Rows review r3 rewrite: "A failed health check stops the pipeline".
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'exit-code-gate',
  w: 400,
  h: 225,
  nodes: [
    { id: 'copy', kind: 'card', x: 16, y: 88, w: 80, h: 48, role: 'copy' },
    {
      id: 'health',
      kind: 'card',
      x: 128,
      y: 88,
      w: 112,
      h: 48,
      role: 'flow',
      children: ['failed'],
    },
    { id: 'failed', kind: 'cross', x: 208, y: 104, role: 'danger' },
    // The steps after it: never run.
    { id: 'next-a', kind: 'empty', x: 272, y: 88, w: 48, h: 48, role: 'neutral', outcome: 'none' },
    { id: 'next-b', kind: 'empty', x: 336, y: 88, w: 48, h: 48, role: 'neutral', outcome: 'none' },
  ],
  edges: [
    { id: 'check', from: 'copy', to: 'health', role: 'neutral' },
    { id: 'stop-a', from: 'health', to: 'next-a', role: 'neutral', outcome: 'none' },
    { id: 'stop-b', from: 'next-a', to: 'next-b', role: 'neutral', outcome: 'none' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'The health check on the copy' },
    { role: 'danger', text: 'It fails: a nonzero exit code' },
    { role: 'neutral', text: 'The next steps do not run' },
  ],
  timeline: [],
  description:
    "A health check on the copy fails, and the pipeline's next steps are empty slots: they do not run.",
};
