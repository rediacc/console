/**
 * for-ai-agents, row `oneShape`: several different commands, one reply shape, one parser. Without a terminal rdc
 * answers in JSON in the same envelope for every command (packages/cli output handling).
 * Rows review r3: not three identical rows any more (three different commands converge on one reply shape), and green
 * no longer means "the same": the only check is the parser reading every reply.
 * Rows review r5 (for-ai-agents r1): three windows funnelling into one card did not read as "one reply shape". Each
 * command now gets its own reply, side by side: the commands differ (sizes, chrome), the three replies are drawn
 * identical (the same fields in the same order), and one parser reads all three.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

/** Each command's row: y, and the command window's width (different commands look different). */
const ROWS = [
  { y: 16, w: 112 },
  { y: 84, w: 72 },
  { y: 152, w: 96 },
];
/** The reply's fields: the same lengths in every reply. */
const FIELDS = [
  { dy: 16, len: 64 },
  { dy: 28, len: 40 },
  { dy: 40, len: 52 },
];

export const scene: Scene = {
  id: 'agent-one-shape',
  w: 400,
  h: 225,
  nodes: [
    ...ROWS.flatMap(({ y, w }, i): NodeSpec[] => [
      // A command.
      { id: `command-${i}`, kind: 'window', x: 16, y, w, h: 56, role: 'neutral' },
      // Its reply: the same fields, in the same order, as every other reply.
      {
        id: `reply-${i}`,
        kind: 'card',
        x: 168,
        y,
        w: 88,
        h: 56,
        role: 'neutral',
        children: FIELDS.map((_, f) => `reply-${i}-field-${f}`),
      },
      ...FIELDS.map(
        ({ dy, len }, f): NodeSpec => ({
          id: `reply-${i}-field-${f}`,
          kind: 'line',
          x: 180,
          y: y + dy,
          to: [{ x: 180 + len, y: y + dy }],
          role: 'flow',
        })
      ),
    ]),
    // One parser reads every reply.
    {
      id: 'parser',
      kind: 'card',
      x: 312,
      y: 84,
      w: 72,
      h: 56,
      role: 'neutral',
      children: ['parsed'],
    },
    { id: 'parsed', kind: 'check', x: 336, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    ...ROWS.map((_, i) => ({
      id: `answer-${i}`,
      from: `command-${i}`,
      to: `reply-${i}`,
      means: 'moves-data' as const,
    })),
    ...ROWS.map((_, i) => ({
      id: `read-${i}`,
      from: `reply-${i}`,
      to: 'parser',
      means: 'moves-data' as const,
      side: 'right' as const,
    })),
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Three different commands' },
    { role: 'flow', text: 'Each reply: the same JSON fields, same order' },
    { role: 'pass', mark: 'tick', text: 'One parser reads every reply' },
  ],
  timeline: [],
  description:
    'Three different commands, each answering with its own reply; the three replies have the same fields in the same order, and one parser reads all three.',
};
