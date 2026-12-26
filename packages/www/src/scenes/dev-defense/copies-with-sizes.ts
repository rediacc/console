/**
 * infrastructure-costs, row `find`: one status list of a machine's copies, each with the disk it uses; the idle one
 * (the largest here) stands out with the kit's waiting mark. Rows review r4: "Running" was green (green is only
 * passed); a running copy is a running step, the blue bar.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'copies-with-sizes',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'status',
      kind: 'card',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: [
        'copy-a',
        'disk-a',
        'run-a',
        'copy-b',
        'disk-b',
        'run-b',
        'copy-c',
        'disk-c',
        'idle',
      ],
    },
    { id: 'copy-a', kind: 'card', x: 32, y: 32, w: 112, h: 44, role: 'copy' },
    { id: 'disk-a', kind: 'row', x: 168, y: 44, count: 2, role: 'copy' },
    { id: 'run-a', kind: 'bar', x: 336, y: 44, w: 32, h: 20, role: 'flow' },
    { id: 'copy-b', kind: 'card', x: 32, y: 88, w: 112, h: 44, role: 'copy' },
    { id: 'disk-b', kind: 'row', x: 168, y: 100, count: 1, role: 'copy' },
    { id: 'run-b', kind: 'bar', x: 336, y: 100, w: 32, h: 20, role: 'flow' },
    // The idle copy: the most disk, and nobody is using it.
    { id: 'copy-c', kind: 'card', x: 32, y: 144, w: 112, h: 44, role: 'copy' },
    { id: 'disk-c', kind: 'row', x: 168, y: 156, count: 4, role: 'copy' },
    // VK7: nothing runs on it (the empty slot where a running bar would be); the pause means waiting only.
    {
      id: 'idle',
      kind: 'empty',
      x: 336,
      y: 156,
      w: 32,
      h: 20,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'copy', text: 'Each copy and the disk it uses' },
    { role: 'flow', text: 'Running' },
    { role: 'neutral', empty: 'nothing', text: 'Idle: nothing running, easy to delete' },
  ],
  timeline: [],
  description:
    'A status list of the copies on one machine, each with the disk blocks it uses; two are running (a blue running bar), and the idle one, the largest, has nothing running.',
};
