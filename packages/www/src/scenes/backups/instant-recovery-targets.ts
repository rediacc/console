/**
 * instant-recovery, row `whereItLands`: the new copy lands where the user chooses, on the broken app's own machine or on
 * another machine; it has its own name, so the broken one stays for a look until the user deletes it.
 * Rows review r3: the red-X box beside a purple copy appeared three times (immutable r3, instant r3, rapid r3); rapid
 * r3 keeps that composition. Here the choice of machine is the picture: one store, two machines, a copy on either.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'instant-recovery-targets',
  w: 400,
  h: 225,
  nodes: [
    // The store the snapshot comes from.
    { id: 'store', kind: 'store', x: 136, y: 16, w: 128, h: 48, role: 'neutral' },
    // This machine: the broken app stays, the new copy lands beside it.
    {
      id: 'here',
      kind: 'region',
      x: 16,
      y: 104,
      w: 168,
      h: 104,
      role: 'neutral',
      children: ['broken', 'copy-here'],
    },
    { id: 'broken', kind: 'card', x: 32, y: 136, w: 64, h: 48, role: 'danger' },
    { id: 'copy-here', kind: 'card', x: 104, y: 136, w: 64, h: 48, role: 'copy' },
    // Or another machine.
    {
      id: 'other',
      kind: 'region',
      x: 216,
      y: 104,
      w: 168,
      h: 104,
      role: 'neutral',
      children: ['copy-there'],
    },
    { id: 'copy-there', kind: 'card', x: 268, y: 136, w: 64, h: 48, role: 'copy' },
  ],
  edges: [
    {
      id: 'restore-here',
      from: 'store',
      to: 'copy-here',
      means: 'restores',
      points: [
        { x: 160, y: 64 },
        { x: 160, y: 96 },
        { x: 136, y: 96 },
        { x: 136, y: 132 },
      ],
    },
    {
      id: 'restore-there',
      from: 'store',
      to: 'copy-there',
      means: 'restores',
      points: [
        { x: 240, y: 64 },
        { x: 240, y: 96 },
        { x: 300, y: 96 },
        { x: 300, y: 132 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'The broken app stays for a look' },
    { role: 'copy', text: 'The new copy: this machine or another' },
    { role: 'flow', mark: 'arrow', text: 'Restored from the store' },
  ],
  timeline: [],
  description:
    'One store above two machines: the restore lands a new copy beside the broken app on its own machine, or on a second machine instead; the broken app stays where it is.',
};
