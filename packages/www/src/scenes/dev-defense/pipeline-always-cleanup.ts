/**
 * integrations, row `cleanup`: a test fails, the cleanup step runs anyway, and the copy is deleted. Rows review r4:
 * the deleted copy is the kit's removed state (struck neutral), the cleanup is a running step (a blue bar), not a
 * blue card, and the steps fill the height.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'pipeline-always-cleanup',
  w: 400,
  h: 225,
  nodes: [
    { id: 'copy', kind: 'card', x: 16, y: 64, w: 72, h: 96, role: 'copy' },
    {
      id: 'test',
      kind: 'card',
      x: 112,
      y: 64,
      w: 72,
      h: 96,
      role: 'neutral',
      children: ['failed'],
    },
    { id: 'failed', kind: 'cross', x: 136, y: 100, size: 24, role: 'danger' },
    // The cleanup step, which always runs.
    { id: 'cleanup', kind: 'bar', x: 208, y: 104, w: 72, h: 20, role: 'flow' },
    {
      id: 'deleted',
      kind: 'card',
      x: 304,
      y: 64,
      w: 80,
      h: 96,
      role: 'neutral',
      state: 'removed',
    },
  ],
  edges: [
    { id: 'to-test', from: 'copy', to: 'test', means: 'links' },
    { id: 'to-cleanup', from: 'test', to: 'cleanup', means: 'links' },
    { id: 'to-delete', from: 'cleanup', to: 'deleted', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'A test fails' },
    { role: 'flow', text: 'The cleanup step runs anyway' },
    { role: 'neutral', line: 'struck', text: 'The copy is deleted' },
  ],
  timeline: [],
  description:
    "A pipeline's steps left to right: the copy, a test step that fails, a cleanup step that runs anyway, and the copy deleted.",
};
