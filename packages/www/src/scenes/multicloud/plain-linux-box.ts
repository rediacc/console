/**
 * vendor-lock-in, row `anyLinux`: one command over SSH prepares a plain Linux server as the new home; no
 * cloud-specific setup. Rows review r3 (vendor-lock-in R3): no crossed cloud colliding with the server, and no cross
 * for "not needed" (a cross means failed).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'plain-linux-box',
  w: 400,
  h: 225,
  nodes: [
    { id: 'command', kind: 'window', x: 16, y: 72, w: 112, h: 72, role: 'neutral' },
    { id: 'server', kind: 'machine', x: 256, y: 64, w: 128, h: 88, role: 'live' },
    { id: 'ready', kind: 'check', x: 308, y: 168, size: 24, role: 'pass' },
  ],
  edges: [{ id: 'ssh', from: 'command', to: 'server', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'One command over SSH' },
    { role: 'live', text: 'A supported Linux server, no cloud setup' },
    { role: 'pass', mark: 'tick', text: 'Prepared as the new home' },
  ],
  timeline: [],
  description:
    'One command over SSH reaches a plain Linux server and prepares it; a check marks it ready.',
};
