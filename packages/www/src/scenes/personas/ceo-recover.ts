/**
 * for-ceos, row `cleanRestore`: after an attack, the restore skips the newer backups (they may already hold the
 * attacker's changes) for the last clean one, which comes back as a new copy and is checked before it goes live.
 * Source: agent/plans/PLAN-backup-program.md (restore as a new copy; snapshots climb unverified, verified, proven).
 * Rows review r3: legend cut to three lines; one restore arrow (flow), kit blocks on one time line.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-recover',
  w: 400,
  h: 225,
  nodes: [
    // The backups in time, oldest left.
    { id: 'time', kind: 'axis', x: 16, y: 64, w: 368, role: 'neutral' },
    { id: 'backup-1', kind: 'block', x: 32, y: 44, role: 'neutral' },
    { id: 'backup-2', kind: 'block', x: 80, y: 44, role: 'neutral' },
    { id: 'last-clean', kind: 'block', x: 128, y: 44, role: 'neutral', strong: true },
    // The attack, and the newer backups that already hold it.
    { id: 'attack', kind: 'line', x: 176, y: 32, to: [{ x: 176, y: 96 }], role: 'danger' },
    { id: 'backup-4', kind: 'block', x: 216, y: 44, role: 'danger' },
    { id: 'backup-5', kind: 'block', x: 264, y: 44, role: 'danger' },
    { id: 'backup-6', kind: 'block', x: 312, y: 44, role: 'danger' },
    // The restore: a new copy of the last clean backup, checked before it goes live.
    {
      id: 'restored',
      kind: 'card',
      x: 76,
      y: 144,
      w: 128,
      h: 48,
      role: 'copy',
      children: ['checked'],
    },
    { id: 'checked', kind: 'check', x: 172, y: 160, role: 'pass' },
  ],
  edges: [{ id: 'restore', from: 'last-clean', to: 'restored', role: 'flow', atX: 140 }],
  labels: [],
  legend: [
    { role: 'danger', text: 'Newer backups may hold the attack' },
    { role: 'flow', text: 'Restored from the last clean one' },
    { role: 'pass', text: 'Checked before it goes live' },
  ],
  timeline: [],
  description:
    'Backups on a time line; after the attack line the newer backups are red, so the restore goes from the last clean one before it to a new copy, which is checked.',
};
