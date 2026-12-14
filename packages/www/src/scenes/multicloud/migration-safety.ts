/**
 * migration-safety, row `encrypted` (the page's mechanism picture): the image is copied as it is, so its pieces
 * travel still locked, and the key stays apart in the config. The provider move with its timed stop is
 * vendor-lock-in's picture (rows review r3, repeats: one home for the provider move), so this one draws no timing.
 * Round 5 (level 2): the machine locks grow to 24 (16 px at 390); the transfer edges say they move data.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'migration-safety',
  w: 400,
  h: 225,
  nodes: [
    // The config holds the key; nothing links it to the move.
    { id: 'config', kind: 'card', x: 152, y: 24, w: 96, h: 48, role: 'neutral', children: ['key'] },
    { id: 'key', kind: 'key', x: 188, y: 36, role: 'secret' },
    // The repository, encrypted on the source and on the target.
    {
      id: 'source',
      kind: 'card',
      x: 16,
      y: 112,
      w: 96,
      h: 68,
      role: 'live',
      children: ['source-lock'],
    },
    { id: 'source-lock', kind: 'lock', x: 52, y: 136, size: 24, role: 'secret' },
    {
      id: 'target',
      kind: 'card',
      x: 288,
      y: 112,
      w: 96,
      h: 68,
      role: 'live',
      children: ['target-lock'],
    },
    { id: 'target-lock', kind: 'lock', x: 324, y: 136, size: 24, role: 'secret' },
    // Two pieces on the way, each still locked.
    { id: 'piece-a', kind: 'block', x: 168, y: 136, role: 'flow', children: ['piece-a-lock'] },
    { id: 'piece-a-lock', kind: 'lock', x: 168, y: 136, size: 20, role: 'secret' },
    { id: 'piece-b', kind: 'block', x: 212, y: 136, role: 'flow', children: ['piece-b-lock'] },
    { id: 'piece-b-lock', kind: 'lock', x: 212, y: 136, size: 20, role: 'secret' },
  ],
  edges: [
    { id: 'out', from: 'source', to: 'piece-a', means: 'moves-data', head: false },
    { id: 'in', from: 'piece-b', to: 'target', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Encrypted repository on both machines' },
    { role: 'flow', text: 'Pieces copied as they are, still locked' },
    { role: 'secret', text: 'The key stays in your config' },
  ],
  timeline: [],
  description:
    'A repository moves from one machine to another; its pieces travel still locked, and the key stays apart in the config.',
};
