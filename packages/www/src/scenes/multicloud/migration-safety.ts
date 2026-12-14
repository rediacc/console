/**
 * migration-safety, row `encrypted` (the page's mechanism picture): the image is copied as it is, so its pieces
 * travel still locked, and the key stays apart in the config. The provider move with its timed stop is
 * vendor-lock-in's picture (rows review r3, repeats: one home for the provider move), so this one draws no timing.
 * Round 5 (level 2): the machine locks grow to 24 (16 px at 390); the transfer edges say they move data.
 * Rows review r5 (migration-safety r1): the locks on the moving pieces were 8 to 10 px on a phone (a 20-unit lock
 * inside a 20-unit block). Now each piece on the way is itself a 32-unit lock (about 26 px at 390), like the locks on
 * both machines, and the legend names the amber locks, the swatch matching the shape.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'migration-safety',
  w: 400,
  h: 225,
  nodes: [
    // The config holds the key; nothing links it to the move.
    { id: 'config', kind: 'card', x: 152, y: 24, w: 96, h: 56, role: 'neutral', children: ['key'] },
    { id: 'key', kind: 'key', x: 184, y: 36, size: 32, role: 'secret' },
    // The repository, encrypted on the source and on the target.
    {
      id: 'source',
      kind: 'card',
      x: 16,
      y: 112,
      w: 96,
      h: 72,
      role: 'live',
      children: ['source-lock'],
    },
    { id: 'source-lock', kind: 'lock', x: 48, y: 132, size: 32, role: 'secret' },
    {
      id: 'target',
      kind: 'card',
      x: 288,
      y: 112,
      w: 96,
      h: 72,
      role: 'live',
      children: ['target-lock'],
    },
    { id: 'target-lock', kind: 'lock', x: 320, y: 132, size: 32, role: 'secret' },
    // Two pieces on the way, each still locked.
    { id: 'piece-a', kind: 'lock', x: 156, y: 132, size: 32, role: 'secret' },
    { id: 'piece-b', kind: 'lock', x: 212, y: 132, size: 32, role: 'secret' },
  ],
  edges: [
    { id: 'out', from: 'source', to: 'piece-a', means: 'moves-data', head: false },
    { id: 'in', from: 'piece-b', to: 'target', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Encrypted repository on both machines' },
    { role: 'secret', mark: 'lock', text: 'Pieces copied as they are, still locked' },
    { role: 'secret', mark: 'key', text: 'The key stays in your config' },
  ],
  timeline: [],
  description:
    'A repository moves from one machine to another; its pieces travel still locked, and the key stays apart in the config.',
};
