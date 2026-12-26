/**
 * for-ceos, row `cleanRestore`: after an attack the newest backups may already hold the attacker's changes, so an
 * earlier, clean one is chosen; the restore is a new copy, checked for health before it goes live. Drawn as the choice
 * a CEO signs off: the newest backup is refused, the last clean one comes back as a checked copy. Source:
 * agent/plans/PLAN-backup-program.md (restore as a new copy, health-checked).
 * Rows review r4: for-ceos r1 repeated rapid-recovery r1 (snapshots on a time line, the attack, the drop to a copy).
 * The CEO angle is the decision, not the time line: two candidates, one refused, one restored. rapid-recovery keeps
 * the time line. Level 2: `denied` stops before the copy with a stop mark; the restore is `restores`; check 24 units.
 * Rows review r5 (for-ceos r1): the green swatch named the purple copy; the swatch is now the copy's (the check
 * sits on it).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-recover',
  w: 400,
  h: 225,
  nodes: [
    // The newest backup: it may already hold the attacker's changes.
    { id: 'newest', kind: 'store', x: 16, y: 24, w: 128, h: 64, role: 'danger' },
    // The last clean backup, from before the attack.
    { id: 'last-clean', kind: 'store', x: 16, y: 136, w: 128, h: 64, role: 'neutral' },
    // The restore: a new copy, checked before it goes live.
    {
      id: 'restored',
      kind: 'card',
      x: 240,
      y: 80,
      w: 144,
      h: 64,
      role: 'copy',
      children: ['checked'],
    },
    { id: 'checked', kind: 'check', x: 300, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    {
      id: 'not-newest',
      from: 'newest',
      to: 'restored',
      means: 'denied',
      points: [
        { x: 144, y: 56 },
        { x: 192, y: 56 },
        { x: 192, y: 96 },
        { x: 228, y: 96 },
      ],
    },
    {
      id: 'restore',
      from: 'last-clean',
      to: 'restored',
      means: 'restores',
      points: [
        { x: 144, y: 168 },
        { x: 192, y: 168 },
        { x: 192, y: 128 },
        { x: 236, y: 128 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'stop', text: 'Not the newest: it may hold attacker changes' },
    { role: 'flow', mark: 'arrow', text: 'The last clean one comes back' },
    { role: 'copy', text: 'A new copy, checked before going live' },
  ],
  timeline: [],
  description:
    'Two backups on the left: the newest, red, is refused before it reaches the restore; the last clean one comes back as a new copy, which is checked before it goes live.',
};
