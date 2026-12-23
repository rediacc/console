/**
 * The video poster's strip of /backup-verification (SPSolutionVideo.astro). It draws what the page says and no more:
 * A backup is restored as a check, and a failure is reported.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'poster-backup-verification',
  w: 400,
  h: 112,
  nodes: [
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 20,
      w: 104,
      h: 72,
      role: 'neutral',
    },
    {
      id: 'restored',
      kind: 'machine',
      x: 164,
      y: 16,
      w: 96,
      h: 80,
      role: 'copy',
      children: ['opens'],
    },
    {
      id: 'opens',
      kind: 'check',
      x: 192,
      y: 40,
      size: 40,
      role: 'pass',
    },
    {
      id: 'phone',
      kind: 'phone',
      x: 328,
      y: 16,
      w: 48,
      h: 80,
      role: 'neutral',
    },
  ],
  edges: [
    {
      id: 'restore',
      from: 'store',
      to: 'restored',
      means: 'restores',
    },
    {
      id: 'tell',
      from: 'restored',
      to: 'phone',
      means: 'notifies',
    },
  ],
  labels: [],
  legend: [],
  timeline: [],
  description: 'A backup is restored as a check, and a failure is reported.',
};
