/**
 * audit-trail, row `portal`: the portal keeps its own record of sign-ins and account events, next to the command-line
 * log.
 * Rows review r3: teal meant "portal" (teal is only the live original now); the generic window mocks are two plain
 * records side by side: the linked command-line log, and the portal's record of sign-ins (a key) and account events.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const ROWS = [0, 1, 2, 3];
const cliLines: NodeSpec[] = ROWS.map((i) => ({
  id: `cli-${i}`,
  kind: 'card',
  x: 40,
  y: 36 + i * 44,
  w: 112,
  h: 28,
  role: 'neutral',
}));
const SIGN_INS = [0, 2];
const portalLines: NodeSpec[] = ROWS.flatMap((i): NodeSpec[] =>
  SIGN_INS.includes(i)
    ? [{ id: `portal-${i}`, kind: 'key', x: 248, y: 36 + i * 44, size: 24, role: 'secret' }]
    : [{ id: `portal-${i}`, kind: 'block', x: 252, y: 40 + i * 44, role: 'neutral', strong: true }]
);

export const scene: Scene = {
  id: 'portal-record',
  w: 400,
  h: 225,
  nodes: [
    // The command-line log: each line linked to the one before.
    {
      id: 'cli-log',
      kind: 'card',
      x: 24,
      y: 20,
      w: 144,
      h: 184,
      role: 'neutral',
      children: cliLines.map((n) => n.id),
    },
    ...cliLines,
    // The portal's own record, apart from it.
    {
      id: 'portal',
      kind: 'card',
      x: 232,
      y: 20,
      w: 144,
      h: 184,
      role: 'neutral',
      children: portalLines.map((n) => n.id),
    },
    ...portalLines,
  ],
  edges: [0, 1, 2].map((i) => ({
    id: `link-${i}`,
    from: `cli-${i}`,
    to: `cli-${i + 1}`,
    role: 'pass' as const,
    head: false,
  })),
  labels: [],
  legend: [
    { role: 'pass', text: 'Command-line log, each line linked' },
    { role: 'secret', text: 'Portal record: sign-ins' },
    { role: 'neutral', text: 'Portal record: account events' },
  ],
  timeline: [],
  description:
    "The command-line log with its lines linked, and beside it the portal's own record of sign-ins, drawn with a key, and account events.",
};
