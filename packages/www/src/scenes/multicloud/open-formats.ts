/**
 * vendor-lock-in, row `formats`: the repository is a LUKS-encrypted disk image on btrfs, so the standard cryptsetup
 * and mount commands open it with the customer's key; no export step.
 * Round 5 (level 2): taller cards (no thin strip), a larger key and lock; the open edge is a plain link.
 * Rows review r5 (vendor-lock-in r2): an amber lock beside an amber key read as two secrets (and as the key-to-lock
 * layout other pages use). Now there is no lock: the key points at the disk image, and the image's files sit inside
 * it, readable in place (no export step, no second box).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'open-formats',
  w: 400,
  h: 225,
  nodes: [
    // The key, used by the standard cryptsetup and mount commands.
    { id: 'key', kind: 'key', x: 40, y: 96, size: 32, role: 'secret' },
    // The encrypted disk image on the local filesystem, its files readable in place.
    {
      id: 'image',
      kind: 'card',
      x: 128,
      y: 40,
      w: 256,
      h: 144,
      role: 'neutral',
      children: ['files-1', 'files-2', 'files-3'],
    },
    { id: 'files-1', kind: 'row', x: 220, y: 72, count: 3, role: 'live' },
    { id: 'files-2', kind: 'row', x: 220, y: 100, count: 3, role: 'live' },
    { id: 'files-3', kind: 'row', x: 220, y: 128, count: 3, role: 'live' },
  ],
  edges: [{ id: 'open', from: 'key', to: 'image', means: 'links' }],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'Your key, with standard cryptsetup and mount' },
    { role: 'neutral', text: 'Encrypted disk image on your filesystem' },
    { role: 'live', text: 'Files readable in place, no export step' },
  ],
  timeline: [],
  description:
    'Your key, used by the standard Linux tools, opens an encrypted disk image on your filesystem, and the files inside it are readable in place.',
};
