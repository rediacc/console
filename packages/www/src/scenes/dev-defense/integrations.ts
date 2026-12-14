/**
 * integrations, the page's mechanism picture: each pipeline run gets its own copy of production, and its tests use
 * only that copy while production keeps serving. Rows review r4 (level 2): the copies are made with the kit's
 * creates-copy (dashed), the runs are things (neutral windows), and blue is only the tests reaching each copy.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'integrations',
  w: 400,
  h: 225,
  nodes: [
    { id: 'production', kind: 'card', x: 16, y: 84, w: 96, h: 56, role: 'live' },
    { id: 'copy-a', kind: 'card', x: 160, y: 40, w: 96, h: 48, role: 'copy' },
    { id: 'copy-b', kind: 'card', x: 160, y: 136, w: 96, h: 48, role: 'copy' },
    { id: 'run-a', kind: 'window', x: 288, y: 32, w: 96, h: 64, role: 'neutral' },
    { id: 'run-b', kind: 'window', x: 288, y: 128, w: 96, h: 64, role: 'neutral' },
  ],
  edges: [
    { id: 'fork-a', from: 'production', to: 'copy-a', means: 'creates-copy', side: 'right' },
    { id: 'fork-b', from: 'production', to: 'copy-b', means: 'creates-copy', side: 'right' },
    { id: 'test-a', from: 'run-a', to: 'copy-a', means: 'moves-data', side: 'left' },
    { id: 'test-b', from: 'run-b', to: 'copy-b', means: 'moves-data', side: 'left' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Production keeps serving' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'Each pipeline run gets its own copy' },
    { role: 'flow', mark: 'arrow', text: "A run's tests use only its copy" },
  ],
  timeline: [],
  description:
    'Production on the left forks two copies; two pipeline runs on the right each test only their own copy.',
};
