/**
 * integrations, row `pipeline`: the job forks production on the customer's own servers, and its tests reach the copy
 * while production keeps serving. Rows review r4 (level 2): the job is a thing (neutral window), not blue; blue is
 * the tests reaching the copy (moves-data), and the fork is the kit's creates-copy (dashed).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ci-job-copy',
  w: 400,
  h: 225,
  nodes: [
    { id: 'job', kind: 'window', x: 16, y: 120, w: 96, h: 64, role: 'neutral' },
    {
      id: 'servers',
      kind: 'region',
      x: 152,
      y: 24,
      w: 232,
      h: 176,
      role: 'neutral',
      children: ['production', 'copy'],
    },
    { id: 'production', kind: 'card', x: 184, y: 48, w: 168, h: 48, role: 'live' },
    { id: 'copy', kind: 'card', x: 184, y: 128, w: 168, h: 48, role: 'copy' },
  ],
  edges: [
    { id: 'fork', from: 'production', to: 'copy', means: 'creates-copy' },
    { id: 'tests', from: 'job', to: 'copy', means: 'moves-data', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Your own servers' },
    { role: 'flow', mark: 'arrow', text: "The job's tests reach the copy" },
    { role: 'live', text: 'Production keeps serving' },
  ],
  timeline: [],
  description:
    'A pipeline job sends its tests to a copy of production on your own servers, while production above it keeps serving.',
};
