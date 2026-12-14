/**
 * vendor-lock-in, row `formats`: the repository is a LUKS-encrypted disk image on btrfs, so the standard cryptsetup
 * and mount commands open it with the customer's key; no export step.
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
      y: 64,
      w: 112,
      h: 88,
      role: 'neutral',
      children: ['sealed'],
    },
    { id: 'sealed', kind: 'lock', x: 60, y: 96, size: 24, role: 'secret' },
    // The key opens it with the standard tools.
    { id: 'key', kind: 'key', x: 180, y: 76, role: 'secret' },
    // The files, readable.
    {
      id: 'files',
      kind: 'card',
      x: 256,
      y: 64,
      w: 128,
      h: 88,
      role: 'live',
      children: ['files-1', 'files-2'],
    },
    { id: 'files-1', kind: 'row', x: 276, y: 84, count: 3, role: 'live' },
    { id: 'files-2', kind: 'row', x: 276, y: 112, count: 3, role: 'live' },
  ],
  edges: [{ id: 'open', from: 'image', to: 'files', role: 'neutral' }],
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
