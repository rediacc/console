/**
 * backup-verification, row `failureReaches`: a failed check or a backup that fell behind reaches people two ways: the
 * daily digest email to the owner and admins, and the machine's health check, which reports it.
 * Rows review r4: "fell behind is not drawn". Two sources now: a failed check (red cross) and a late backup (amber
 * outline with the clock: stale), each sent to the phone's digest and to the machine's health check.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-failure-alert',
  w: 400,
  h: 225,
  nodes: [
    // A failed check.
    {
      id: 'failed',
      kind: 'card',
      x: 16,
      y: 24,
      w: 112,
      h: 64,
      role: 'danger',
      children: ['failed-mark'],
    },
    { id: 'failed-mark', kind: 'cross', x: 60, y: 44, size: 24, role: 'danger' },
    // A backup that fell behind.
    {
      id: 'late',
      kind: 'card',
      x: 16,
      y: 136,
      w: 112,
      h: 64,
      role: 'warn',
      children: ['late-mark'],
    },
    { id: 'late-mark', kind: 'clock', x: 60, y: 156, size: 24, role: 'warn' },
    // The daily digest, on a phone.
    { id: 'phone', kind: 'phone', x: 272, y: 16, w: 48, h: 80, role: 'neutral' },
    // The machine's health check fails.
    { id: 'machine', kind: 'machine', x: 248, y: 136, w: 96, h: 64, role: 'neutral' },
    { id: 'health', kind: 'badge', x: 356, y: 156, size: 24, mark: 'cross', role: 'danger' },
  ],
  edges: [
    { id: 'failed-digest', from: 'failed', to: 'phone', means: 'notifies', side: 'right' },
    { id: 'failed-health', from: 'failed', to: 'machine', means: 'notifies', side: 'right' },
    { id: 'late-digest', from: 'late', to: 'phone', means: 'notifies', side: 'right' },
    { id: 'late-health', from: 'late', to: 'machine', means: 'notifies', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'A failed check fails the health check' },
    { role: 'warn', text: 'So does a backup that fell behind' },
    { role: 'flow', text: 'Both reach the daily digest email' },
  ],
  timeline: [],
  description:
    'A failed check and a backup that fell behind, on the left, each reach two places: a phone that gets the daily digest email, and the machine whose health check fails.',
};
