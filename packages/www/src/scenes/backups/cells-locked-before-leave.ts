/**
 * encryption, row `backups`, the home of "the store cannot read it": readable pieces on your machine are locked with
 * your key before they leave; only locked pieces reach the backup store, and reading them there gives nothing.
 * Rows review r3: one home for "store can't read it" (this row); immutable-backups r2 is re-angled to "only what
 * changed", and the encryption mechanism to "your key, not ours".
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cells-locked-before-leave',
  w: 400,
  h: 225,
  nodes: [
    // Your machine: readable pieces, locked at its edge with your key.
    {
      id: 'machine',
      kind: 'region',
      x: 16,
      y: 40,
      w: 168,
      h: 120,
      role: 'neutral',
      children: ['readable-a', 'readable-b', 'locks'],
    },
    { id: 'readable-a', kind: 'row', x: 32, y: 68, count: 3, role: 'live' },
    { id: 'readable-b', kind: 'row', x: 32, y: 112, count: 3, role: 'live' },
    { id: 'locks', kind: 'lock', x: 144, y: 88, size: 24, role: 'secret' },
    // The store holds only locked pieces; reading them gives nothing.
    {
      id: 'store',
      kind: 'store',
      x: 248,
      y: 40,
      w: 136,
      h: 88,
      role: 'neutral',
      lock: 'closed',
      children: ['locked'],
    },
    { id: 'locked', kind: 'row', x: 280, y: 84, count: 3, role: 'neutral' },
    { id: 'unread', kind: 'empty', x: 304, y: 172, w: 24, h: 20, role: 'neutral', outcome: 'none' },
  ],
  edges: [
    { id: 'leave', from: 'locks', to: 'store', role: 'flow', side: 'right' },
    { id: 'read', from: 'store', to: 'unread', role: 'neutral', outcome: 'none', atX: 316 },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Readable data on your machine' },
    { role: 'secret', text: 'Your key locks it before it leaves' },
    { role: 'neutral', text: 'The store holds data it cannot read' },
  ],
  timeline: [],
  description:
    'Readable pieces on your machine are locked with your key at its edge; only locked pieces reach the backup store, and reading them there gives nothing.',
};
