/**
 * for-ceos mechanism: the round trip of a backup in business terms. The keys are kept in the company's config, backups leave
 * only locked, and after an attack the last clean snapshot comes back as a new copy, checked before it goes live.
 * Source: agent/plans/PLAN-backup-program.md live records (the store sees only ciphertext; restore as a new copy).
 * Rows review r3: six legend lines cut to three; the attack itself is the `cleanRestore` row's picture.
 * Level 2: the backup is `moves-data`, the way back `restores`; the check is 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'for-ceos',
  w: 400,
  h: 225,
  nodes: [
    // The company's app, with its key.
    { id: 'app', kind: 'card', x: 16, y: 40, w: 112, h: 64, role: 'live', children: ['key'] },
    { id: 'key', kind: 'key', x: 60, y: 60, role: 'secret' },
    // Storage the company chooses: only locked data.
    { id: 'store', kind: 'store', x: 240, y: 44, w: 144, h: 56, role: 'neutral', lock: 'closed' },
    // A clean snapshot back as a new copy, checked.
    {
      id: 'restored',
      kind: 'card',
      x: 128,
      y: 152,
      w: 144,
      h: 48,
      role: 'copy',
      children: ['checked'],
    },
    { id: 'checked', kind: 'check', x: 236, y: 164, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'backup', from: 'app', to: 'store', means: 'moves-data' },
    {
      id: 'restore',
      from: 'store',
      to: 'restored',
      means: 'restores',
      points: [
        { x: 312, y: 100 },
        { x: 312, y: 176 },
        { x: 276, y: 176 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'The keys are kept in your config' },
    { role: 'flow', mark: 'arrow', text: 'Backups out locked, a clean one back' },
    { role: 'pass', mark: 'tick', text: 'Checked before it goes live' },
  ],
  timeline: [],
  description:
    "The company's app keeps its key; backups travel to a locked store of the company's choosing, and a clean snapshot comes back as a new copy, checked before it goes live.",
};
