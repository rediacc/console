/**
 * for-ctos, row `drill`: a backup is restored onto a spare machine as a drill copy, passes its health check and is
 * deleted, while production serves above. Source: agent/plans/PLAN-backup-program.md live records (restore as a new
 * copy, health check).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cto-drill-cycle',
  w: 400,
  h: 225,
  nodes: [
    // Production, serving the whole time.
    { id: 'production', kind: 'card', x: 16, y: 32, w: 368, h: 48, role: 'live' },
    // The drill: the backup, restored as a copy, checked, then deleted.
    { id: 'backup', kind: 'store', x: 16, y: 128, w: 96, h: 56, role: 'neutral' },
    {
      id: 'drill-copy',
      kind: 'card',
      x: 156,
      y: 128,
      w: 96,
      h: 56,
      role: 'copy',
      children: ['healthy'],
    },
    { id: 'healthy', kind: 'check', x: 196, y: 148, role: 'pass' },
    { id: 'deleted', kind: 'card', x: 296, y: 132, w: 88, h: 48, role: 'neutral', line: 'struck' },
  ],
  edges: [
    { id: 'restore', from: 'backup', to: 'drill-copy', role: 'flow' },
    { id: 'delete', from: 'drill-copy', to: 'deleted', role: 'neutral' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'Backup restored as a drill copy' },
    { role: 'pass', text: 'Health check passes' },
    { role: 'neutral', line: 'struck', text: 'Then the copy is deleted' },
  ],
  timeline: [],
  description:
    'Production serves along the top; below, a backup is restored as a drill copy, which passes its health check and is then deleted.',
};
