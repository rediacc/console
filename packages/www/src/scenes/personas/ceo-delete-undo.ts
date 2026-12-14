/**
 * for-ceos, row `deleteWaits`: someone deletes a backup, and the owner and the admins hear within the hour. Source:
 * agent/plans/PLAN-backup-critical-tier.md (delete requests notify the owner and admins; deletes wait a server-enforced
 * window, default 7 days). The picture draws the notice (the heading's claim), not the 7-day wait.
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
      y: 84,
      w: 112,
      h: 56,
      role: 'neutral',
      children: ['delete'],
    },
    { id: 'delete', kind: 'cross', x: 96, y: 104, size: 20, role: 'danger' },
    // Within the hour.
    { id: 'hour', kind: 'clock', x: 196, y: 100, size: 24, role: 'neutral' },
    // The owner's and an admin's phones, each with the email.
    { id: 'owner', kind: 'phone', x: 320, y: 16, role: 'neutral', children: ['owner-mail'] },
    { id: 'owner-mail', kind: 'block', x: 332, y: 44, role: 'flow' },
    { id: 'admin', kind: 'phone', x: 320, y: 128, role: 'neutral', children: ['admin-mail'] },
    { id: 'admin-mail', kind: 'block', x: 332, y: 156, role: 'flow' },
  ],
  edges: [
    { id: 'tell-owner', from: 'backups', to: 'owner', role: 'flow', side: 'right' },
    { id: 'tell-admin', from: 'backups', to: 'admin', role: 'flow', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'Someone deletes a backup' },
    { role: 'flow', text: 'An email goes out within the hour' },
    { role: 'neutral', text: 'The owner and the admins are told' },
  ],
  timeline: [],
  description:
    'A delete request against the backups sends an email at once to the owner and the admins on their phones, within the hour.',
};
