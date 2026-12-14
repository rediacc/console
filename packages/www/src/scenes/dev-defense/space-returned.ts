/**
 * infrastructure-costs, row `delete`: deleting a copy frees its disk; a copy that is only stopped keeps it.
 * Rows review r3: this row is the home of "deleting frees space" (safe-os smallCopy is re-angled to the throw-away
 * copy with the live app untouched).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'space-returned',
  w: 400,
  h: 225,
  nodes: [
    // A stopped copy: waiting, its own blocks still on the disk.
    {
      id: 'stopped',
      kind: 'card',
      x: 16,
      y: 48,
      w: 128,
      h: 44,
      role: 'copy',
      children: ['paused'],
    },
    { id: 'paused', kind: 'gap', x: 108, y: 60, w: 24, h: 20, role: 'warn' },
    { id: 'stopped-blocks', kind: 'row', x: 200, y: 60, count: 3, role: 'copy' },
    // A deleted copy: its places on the disk are empty, the space free again.
    { id: 'deleted', kind: 'card', x: 16, y: 132, w: 128, h: 44, role: 'neutral', line: 'struck' },
    { id: 'freed-a', kind: 'empty', x: 200, y: 144, role: 'neutral', outcome: 'none' },
    { id: 'freed-b', kind: 'empty', x: 228, y: 144, role: 'neutral', outcome: 'none' },
    { id: 'freed-c', kind: 'empty', x: 256, y: 144, role: 'neutral', outcome: 'none' },
    { id: 'free', kind: 'check', x: 304, y: 144, size: 20, role: 'pass' },
  ],
  edges: [
    { id: 'stopped-disk', from: 'stopped', to: 'stopped-blocks', role: 'neutral', side: 'right' },
    { id: 'deleted-disk', from: 'deleted', to: 'freed-a', role: 'neutral', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'warn', text: 'Stopped copy: its disk stays in use' },
    { role: 'neutral', line: 'struck', text: 'Deleted copy: nothing left on disk' },
    { role: 'pass', text: 'Its space is free again' },
  ],
  timeline: [],
  description:
    "A stopped copy, marked as paused, still holds its blocks on the disk; a deleted copy's places on the disk are empty and its space is free again.",
};
