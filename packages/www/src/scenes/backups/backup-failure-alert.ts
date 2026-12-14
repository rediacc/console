/**
 * backup-verification, row `failureReaches`: a failed backup reaches people two ways: the daily digest email to the
 * owner and admins, and the machine's health check, which reports the failure.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-failure-alert',
  w: 400,
  h: 225,
  nodes: [
    // The failed backup.
    {
      id: 'failed',
      kind: 'card',
      x: 16,
      y: 84,
      w: 112,
      h: 56,
      role: 'danger',
      children: ['failed-mark'],
    },
    { id: 'failed-mark', kind: 'cross', x: 60, y: 100, size: 24, role: 'danger' },
    // The daily digest, on a phone, once a day.
    { id: 'phone', kind: 'phone', x: 248, y: 16, w: 48, h: 80, role: 'neutral' },
    { id: 'daily', kind: 'clock', x: 320, y: 40, size: 24, role: 'neutral' },
    // The machine's health check fails.
    { id: 'machine', kind: 'machine', x: 224, y: 136, w: 96, h: 64, role: 'neutral' },
    { id: 'health', kind: 'badge', x: 336, y: 156, size: 24, mark: 'cross', role: 'danger' },
  ],
  edges: [
    { id: 'digest', from: 'failed', to: 'phone', role: 'flow', side: 'right' },
    { id: 'check', from: 'failed', to: 'machine', role: 'flow', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'A failed backup fails the health check' },
    { role: 'flow', text: 'And reaches the daily digest email' },
    { role: 'neutral', text: 'Once a day, to owners and admins' },
  ],
  timeline: [],
  description:
    'A failed backup on the left reaches two places: a phone that gets the daily digest email, and the machine whose health check fails.',
};
