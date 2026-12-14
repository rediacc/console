/**
 * vendor-lock-in, row `formats`: the repository is a LUKS-encrypted disk image on btrfs, so the standard cryptsetup
 * and mount commands open it with the customer's key; no export step.
 * Round 5 (level 2): taller cards (no thin strip), a larger key and lock; the open edge is a plain link.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'open-formats',
  w: 400,
  h: 225,
  nodes: [
    // The encrypted disk image on the customer's filesystem.
    {
      id: 'image',
      kind: 'card',
      x: 16,
      y: 56,
      w: 112,
      h: 112,
      role: 'neutral',
      children: ['sealed'],
    },
    { id: 'sealed', kind: 'lock', x: 56, y: 96, size: 32, role: 'secret' },
    // The key opens it with the standard tools.
    { id: 'key', kind: 'key', x: 176, y: 72, size: 32, role: 'secret' },
    // The files, readable.
    {
      id: 'files',
      kind: 'card',
      x: 256,
      y: 56,
      w: 128,
      h: 112,
      role: 'live',
      children: ['files-1', 'files-2', 'files-3'],
    },
    { id: 'files-1', kind: 'row', x: 276, y: 80, count: 3, role: 'live' },
    { id: 'files-2', kind: 'row', x: 276, y: 108, count: 3, role: 'live' },
    { id: 'files-3', kind: 'row', x: 276, y: 136, count: 3, role: 'live' },
  ],
  edges: [{ id: 'open', from: 'image', to: 'files', means: 'links' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Encrypted disk image on your filesystem' },
    { role: 'secret', text: 'Your key, with standard cryptsetup and mount' },
    { role: 'live', text: 'Files readable, no export step' },
  ],
  timeline: [],
  description:
    "A locked disk image on the customer's filesystem is opened with their key by the standard Linux tools, and its files are readable.",
};
