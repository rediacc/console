/**
 * for-ceos, row `deleteWaits`: a delete request against the backups tells the owner and the admins within the hour,
 * and the delete waits 7 days by default, so there is time to cancel it. Source: agent/plans/PLAN-backup-program.md
 * (delete through the account server, 7-day delay by default, cancellable; email to the owner and admins).
 * Rows review r4: "the 7-day wait is not drawn"; the review's rewrite "A deleted backup waits 7 days, and you hear
 * within the hour". The wait is a row of 7 amber-outline days under the backups (immutable-backups keeps its delete
 * time line with the undo).
 * Level 2: the alerts are `notifies`; the 7 days are drawn as a row of 7 blocks (figure); the request is a threat.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-delete-undo',
  w: 400,
  h: 225,
  nodes: [
    // The backups, and a delete request against them.
    {
      id: 'backups',
      kind: 'store',
      x: 16,
      y: 40,
      w: 188,
      h: 64,
      role: 'neutral',
      children: ['delete'],
    },
    { id: 'delete', kind: 'cross', x: 168, y: 64, size: 24, role: 'danger' },
    // The 7 days the delete waits, one block a day.
    { id: 'wait', kind: 'row', x: 16, y: 148, count: 7, role: 'warn' },
    // The owner's and an admin's phones, each with the email.
    { id: 'owner', kind: 'phone', x: 336, y: 16, role: 'neutral', children: ['owner-mail'] },
    { id: 'owner-mail', kind: 'block', x: 348, y: 44, role: 'flow' },
    { id: 'admin', kind: 'phone', x: 336, y: 120, role: 'neutral', children: ['admin-mail'] },
    { id: 'admin-mail', kind: 'block', x: 348, y: 148, role: 'flow' },
  ],
  edges: [
    { id: 'tell-owner', from: 'backups', to: 'owner', means: 'notifies', side: 'right' },
    { id: 'tell-admin', from: 'backups', to: 'admin', means: 'notifies', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'Someone asks to delete a backup' },
    { role: 'flow', text: 'The owner and admins hear within the hour' },
    { role: 'warn', text: 'The delete waits 7 days: time to cancel' },
  ],
  timeline: [],
  description:
    'A delete request against the backups sends an email to the owner and an admin on their phones, while under the backups a row of seven days shows how long the delete waits before it can happen.',
  figures: [{ text: '7 days', drawn: 'wait' }],
};
