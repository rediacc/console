/**
 * cloud-outage-protection, row `monitor`: a machine's backup status lists every destination with its last run; two
 * are up to date, one has fallen behind.
 * Rows review r3 (cloud-outage R3): behind is the warn role (amber outline, a clock), not red.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'backup-site-status',
  w: 400,
  h: 225,
  nodes: [
    { id: 'machine', kind: 'machine', x: 16, y: 80, w: 96, h: 64, role: 'live' },
    { id: 'dest-1', kind: 'store', x: 200, y: 20, w: 128, h: 44, role: 'neutral' },
    { id: 'fresh-1', kind: 'check', x: 344, y: 32, size: 20, role: 'pass' },
    { id: 'dest-2', kind: 'store', x: 200, y: 84, w: 128, h: 44, role: 'neutral' },
    { id: 'fresh-2', kind: 'check', x: 344, y: 96, size: 20, role: 'pass' },
    { id: 'dest-3', kind: 'store', x: 200, y: 148, w: 128, h: 44, role: 'warn' },
    { id: 'behind', kind: 'clock', x: 344, y: 160, size: 20, role: 'warn' },
  ],
  edges: [
    { id: 'to-1', from: 'machine', to: 'dest-1', means: 'links', side: 'right' },
    { id: 'to-2', from: 'machine', to: 'dest-2', means: 'links', side: 'right' },
    { id: 'to-3', from: 'machine', to: 'dest-3', means: 'links', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Each backup destination of one machine' },
    { role: 'pass', mark: 'tick', text: 'Last run recent: up to date' },
    { role: 'warn', text: 'Fallen behind: its last run is old' },
  ],
  timeline: [],
  description:
    "A machine's three backup destinations: two up to date with a check, one fallen behind, outlined amber with a clock.",
};
