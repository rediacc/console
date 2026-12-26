/**
 * backup-verification, row `failureReaches`: a failed check or a backup that fell behind reaches people two ways: the
 * daily digest email to the owner and admins, and the machine's health check, which reports it.
 * Rows review r4: "fell behind is not drawn". Two sources now: a failed check (red cross) and a late backup (amber
 * outline with the clock: stale).
 * Rows review r5: "tangled lines, the phone is not email". The two sources sit in one box (the backups), and two
 * lines fan out of it without crossing: to an envelope (a grey card with its flap drawn as a free line, the mail mark
 * the kit lacks) and to the machine, whose health check fails.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-failure-alert',
  w: 400,
  h: 225,
  nodes: [
    // The backups: a failed check and a backup that fell behind.
    {
      id: 'backups',
      kind: 'region',
      x: 16,
      y: 24,
      w: 128,
      h: 176,
      role: 'neutral',
      children: ['failed', 'failed-mark', 'late', 'late-mark'],
    },
    {
      id: 'failed',
      kind: 'card',
      x: 32,
      y: 40,
      w: 96,
      h: 64,
      role: 'danger',
      children: ['failed-mark'],
    },
    { id: 'failed-mark', kind: 'cross', x: 68, y: 60, size: 24, role: 'danger' },
    {
      id: 'late',
      kind: 'card',
      x: 32,
      y: 120,
      w: 96,
      h: 64,
      role: 'warn',
      children: ['late-mark'],
    },
    { id: 'late-mark', kind: 'clock', x: 68, y: 140, size: 24, role: 'warn' },
    // The daily digest: an envelope.
    {
      id: 'email',
      kind: 'card',
      x: 256,
      y: 24,
      w: 112,
      h: 72,
      role: 'neutral',
      children: ['email-flap'],
    },
    {
      id: 'email-flap',
      kind: 'line',
      x: 260,
      y: 28,
      to: [
        { x: 312, y: 64 },
        { x: 364, y: 28 },
      ],
      role: 'neutral',
    },
    // The machine's health check fails.
    { id: 'machine', kind: 'machine', x: 256, y: 136, w: 96, h: 64, role: 'neutral' },
    // VK7: the kit's plain cross, as every other picture draws a failure (a circled one stood out in round 6).
    { id: 'health', kind: 'cross', x: 360, y: 156, size: 24, role: 'danger' },
  ],
  edges: [
    { id: 'digest', from: 'backups', to: 'email', means: 'notifies', side: 'right' },
    { id: 'health-check', from: 'backups', to: 'machine', means: 'notifies', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'A failed check fails the health check' },
    { role: 'warn', text: 'So does a backup that fell behind' },
    { role: 'neutral', text: 'Both reach the daily digest email' },
  ],
  timeline: [],
  description:
    'A failed check and a backup that fell behind, together on the left, each reach two places by lines that fan out: an envelope, the daily digest email, and the machine, whose health check fails.',
};
