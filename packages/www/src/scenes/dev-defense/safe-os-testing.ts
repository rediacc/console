/**
 * safe-os-testing, row `copyFirst` and the page's mechanism picture: the update runs on a copy first; the live step
 * waits until the copy passes its health check (and a passkey approves it, in the row's words). Rows review r3: the
 * passkey approval's picture lives on the /ai page; this one shows the order, copy first and live waiting. Rows
 * review r4: the marks were too small at 390 and the update was a blue window; the update is a thing (neutral
 * window), blue is the update landing on the copy, and the marks are 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'safe-os-testing',
  w: 400,
  h: 225,
  nodes: [
    { id: 'update', kind: 'window', x: 16, y: 128, w: 96, h: 64, role: 'neutral' },
    { id: 'copy', kind: 'card', x: 152, y: 132, w: 112, h: 56, role: 'copy', children: ['passes'] },
    { id: 'passes', kind: 'check', x: 228, y: 148, size: 24, role: 'pass' },
    { id: 'waits', kind: 'gap', x: 316, y: 148, w: 24, h: 24, role: 'warn' },
    { id: 'live', kind: 'card', x: 272, y: 32, w: 112, h: 56, role: 'live' },
  ],
  edges: [
    { id: 'apply', from: 'update', to: 'copy', means: 'moves-data', side: 'right' },
    { id: 'hold', from: 'copy', to: 'waits', means: 'links', side: 'right' },
    { id: 'then-live', from: 'waits', to: 'live', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'The update runs on the copy first' },
    { role: 'pass', mark: 'tick', text: 'The copy passes its health check' },
    { role: 'warn', mark: 'pause', text: 'The live step waits for a passkey' },
  ],
  timeline: [],
  description:
    'An update goes onto a copy, the copy passes its check, and the step to the live app above waits behind a pause mark.',
};
