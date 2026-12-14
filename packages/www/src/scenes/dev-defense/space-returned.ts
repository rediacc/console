/**
 * infrastructure-costs, row `delete`: deleting a copy frees its disk; a copy that is only stopped keeps it.
 * Rows review r3: this row is the home of "deleting frees space" (safe-os smallCopy is re-angled to the throw-away
 * copy with the live app untouched). Rows review r4 (level 2): the deleted copy is the kit's removed state, the
 * freed places are EmptySlots meaning "nothing there", and the ties to the disk are plain relations (links).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const freed = (id: string, x: number) =>
  ({
    id,
    kind: 'empty',
    x,
    y: 140,
    role: 'neutral',
    outcome: 'none',
    meaning: 'nothing',
  }) as const;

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
      y: 40,
      w: 128,
      h: 56,
      role: 'copy',
      children: ['paused'],
    },
    { id: 'paused', kind: 'gap', x: 104, y: 56, w: 24, h: 24, role: 'warn' },
    { id: 'stopped-blocks', kind: 'row', x: 200, y: 56, count: 3, role: 'copy' },
    // A deleted copy: its places on the disk are empty, the space free again.
    {
      id: 'deleted',
      kind: 'card',
      x: 16,
      y: 128,
      w: 128,
      h: 56,
      role: 'neutral',
      state: 'removed',
    },
    freed('freed-a', 200),
    freed('freed-b', 228),
    freed('freed-c', 256),
  ],
  edges: [
    { id: 'stopped-disk', from: 'stopped', to: 'stopped-blocks', means: 'links', side: 'right' },
    { id: 'deleted-disk', from: 'deleted', to: 'freed-a', means: 'links', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'warn', text: 'Stopped copy: its disk stays in use' },
    { role: 'neutral', line: 'struck', text: 'A deleted copy' },
    { role: 'neutral', empty: 'nothing', text: 'Its disk space is free again' },
  ],
  timeline: [],
  description:
    "A stopped copy, marked as paused, still holds its blocks on the disk; a deleted copy's places on the disk are empty, its space free again.",
};
