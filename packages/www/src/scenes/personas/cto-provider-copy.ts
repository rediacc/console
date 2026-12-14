/**
 * for-ctos, row `exitIsCopy`: the data is a standard Linux disk image: LUKS encryption on a btrfs filesystem, both
 * built into Linux, so nothing has to be converted before it moves. Source: packages/www/src/content/docs/en/
 * architecture.md (LUKS-encrypted btrfs volume per repository) and server-reference.md (datastore).
 * Rows review r3: the provider-to-provider copy is vendor-lock-in's picture; this row now shows the standard format
 * itself (the parts the data is made of), and the moved copy is no longer dashed teal.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cto-provider-copy',
  w: 400,
  h: 225,
  nodes: [
    // The filesystem the image lives on (btrfs, a standard Linux filesystem).
    {
      id: 'filesystem',
      kind: 'region',
      x: 64,
      y: 24,
      w: 272,
      h: 176,
      role: 'neutral',
      children: ['image', 'luks', 'data'],
    },
    // The disk image, locked with LUKS (standard Linux encryption), holding the app's data.
    { id: 'image', kind: 'card', x: 104, y: 56, w: 192, h: 112, role: 'live' },
    { id: 'luks', kind: 'lock', x: 184, y: 72, size: 32, role: 'secret' },
    { id: 'data', kind: 'row', x: 144, y: 124, count: 4, role: 'live' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'live', text: 'Your data: one disk image' },
    { role: 'secret', text: 'Locked with LUKS, standard Linux encryption' },
    { role: 'neutral', text: 'On btrfs, a standard Linux filesystem' },
  ],
  timeline: [],
  description:
    'A disk image holding the app data, locked with a padlock, sits inside a plain filesystem: each layer a standard Linux part.',
};
