/**
 * integrations, row `cleanup`: a test fails, the cleanup step runs anyway, and the copy is deleted.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'pipeline-always-cleanup',
  w: 400,
  h: 225,
  nodes: [
    { id: 'copy', kind: 'card', x: 16, y: 88, w: 72, h: 48, role: 'copy' },
    {
      id: 'test',
      kind: 'card',
      x: 112,
      y: 88,
      w: 72,
      h: 48,
      role: 'neutral',
      children: ['failed'],
    },
    { id: 'failed', kind: 'cross', x: 140, y: 104, role: 'danger' },
    { id: 'cleanup', kind: 'card', x: 208, y: 88, w: 72, h: 48, role: 'flow' },
    { id: 'deleted', kind: 'card', x: 304, y: 88, w: 80, h: 48, role: 'neutral', line: 'struck' },
  ],
  edges: [
    { id: 'to-test', from: 'copy', to: 'test', role: 'neutral' },
    { id: 'to-cleanup', from: 'test', to: 'cleanup', role: 'flow' },
    { id: 'to-delete', from: 'cleanup', to: 'deleted', role: 'flow' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'A test fails' },
    { role: 'flow', text: 'The cleanup step runs anyway' },
    { role: 'neutral', line: 'struck', text: 'The copy is deleted' },
  ],
  timeline: [],
  description:
    "A pipeline's steps left to right: the copy, a test step that fails, a cleanup step that runs anyway, and the copy deleted.",
};
