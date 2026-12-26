/**
 * audit-trail, row `portal`: the portal keeps its own record of sign-ins and account events, apart from the
 * command-line log.
 * Rows review r3: teal meant "portal" (teal is only the live original now).
 * Rows review r4: sign-ins were drawn as keys (amber is keys only), and the two grey panels could not be told apart.
 * Now the command-line log is a card of linked lines and the portal is a window (a web page) whose record lines each
 * carry a check: a sign-in let through. The heading names the sign-ins (copy reworded).
 * Rows review r5: "the ticks read as passed sign-ins" (green as a category). The portal's record lines are plain
 * neutral rows (a block and a line each), the same weight as the log's lines; the window shape tells them apart.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const ROWS = [0, 1, 2, 3] as const;
const cliLines: NodeSpec[] = ROWS.map((i) => ({
  id: `cli-${i}`,
  kind: 'card',
  x: 40,
  y: 36 + i * 44,
  w: 112,
  h: 28,
  role: 'neutral',
}));
const portalLines: NodeSpec[] = ROWS.flatMap((i): NodeSpec[] => [
  { id: `sign-in-${i}`, kind: 'block', x: 248, y: 76 + i * 32, role: 'neutral' },
  {
    id: `sign-in-${i}-text`,
    kind: 'line',
    x: 280,
    y: 84 + i * 32,
    to: [{ x: 352, y: 84 + i * 32 }],
    role: 'neutral',
  },
]);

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
      kind: 'window',
      x: 232,
      y: 20,
      w: 144,
      h: 184,
      role: 'neutral',
      children: portalLines.map((n) => n.id),
    },
    ...portalLines,
  ],
  edges: ROWS.slice(0, 3).map((i) => ({
    id: `link-${i}`,
    from: `cli-${i}`,
    to: `cli-${i + 1}`,
    means: 'links' as const,
    head: false,
  })),
  labels: [],
  legend: [
    { role: 'neutral', text: 'The command-line log, each line linked' },
    { role: 'neutral', text: "The portal's own record of sign-ins, apart" },
  ],
  timeline: [],
  description:
    'The command-line log with its lines linked, and apart from it a portal window with its own record, one plain line per sign-in or account event.',
};
