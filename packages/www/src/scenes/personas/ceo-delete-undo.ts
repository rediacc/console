/**
 * for-ceos, row `deleteWaits`: a delete request against the backups tells the owner and the admins within the hour,
 * and the delete waits 7 days by default, so there is time to cancel it. Source: agent/plans/PLAN-backup-program.md
 * (delete through the account server, 7-day delay by default, cancellable; email to the owner and admins).
 * Rows review r4: "the 7-day wait is not drawn"; the review's rewrite that a deleted backup waits 7 days, with the
 * team told within the hour.
 * Rows review r5 (for-ceos r4): two phones and seven amber squares were unexplained, and the picture looked like
 * backups' failure alert. Now one notice (the request, a command window, tells one phone) and the 7 days as a scale:
 * a waiting bar over an axis with a tick a day. immutable-backups keeps the undo and the backup's fate; this row is
 * about hearing first and having the week to act.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

/** 7 days, 32 units a day, from x 156. */
const DAYS = Array.from({ length: 8 }, (_, i) => 156 + i * 32);

export const scene: Scene = {
  id: 'ceo-delete-undo',
  w: 400,
  h: 225,
  nodes: [
    // The delete request (a command), and the one notice it sends.
    { id: 'request', kind: 'window', x: 16, y: 16, w: 112, h: 64, role: 'neutral' },
    { id: 'phone', kind: 'phone', x: 48, y: 120, role: 'neutral', children: ['notice'] },
    { id: 'notice', kind: 'block', x: 60, y: 148, role: 'flow' },
    // The 7 days the delete waits, on a scale of one tick a day.
    { id: 'wait', kind: 'bar', x: 156, y: 112, w: 224, h: 24, role: 'warn' },
    { id: 'days', kind: 'axis', x: 156, y: 152, w: 224, ticks: DAYS, tick: 20, role: 'neutral' },
  ],
  edges: [
    { id: 'tell', from: 'request', to: 'phone', means: 'notifies' },
    // The request starts the wait.
    {
      id: 'starts',
      from: 'request',
      to: 'wait',
      means: 'links',
      points: [
        { x: 128, y: 48 },
        { x: 168, y: 48 },
        { x: 168, y: 108 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'A delete request' },
    { role: 'flow', text: 'Owner and admins are told within the hour' },
    { role: 'warn', text: 'The delete waits 7 days: time to cancel' },
  ],
  timeline: [],
  description:
    'A delete request sends one notice down to a phone; beside it, the delete waits on a scale of seven days, one tick a day, which is the time to cancel it.',
  figures: [{ text: '7 days', drawn: 'wait' }],
};
