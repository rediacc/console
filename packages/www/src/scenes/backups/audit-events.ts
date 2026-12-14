/**
 * audit-trail, row `events`: every config change, refusal and secret reveal made with the command-line tool is
 * written to one log, on by default.
 * Rows review r3: the filter chips meant nothing and teal stood for something that is not live. The picture keeps one
 * claim: the tool writes all three kinds of event, each a line of one log, each kind in its own role.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// The log, newest at the bottom: a config change, a refusal, a secret reveal, mixed as they happen.
const KINDS = ['neutral', 'danger', 'neutral', 'secret', 'danger'] as const;
const entries: NodeSpec[] = KINDS.flatMap((role, i): NodeSpec[] => [
  { id: `entry-${i}`, kind: 'block', x: 216, y: 40 + i * 32, role, strong: role !== 'neutral' },
  {
    id: `entry-${i}-text`,
    kind: 'line',
    x: 252,
    y: 48 + i * 32,
    to: [{ x: 360, y: 48 + i * 32 }],
    role: 'neutral',
  },
]);

export const scene: Scene = {
  id: 'audit-events',
  w: 400,
  h: 225,
  nodes: [
    // The command-line tool.
    { id: 'cli', kind: 'window', x: 16, y: 80, w: 112, h: 64, role: 'neutral' },
    // One log, on by default.
    {
      id: 'log',
      kind: 'card',
      x: 200,
      y: 24,
      w: 184,
      h: 176,
      role: 'neutral',
      children: entries.map((n) => n.id),
    },
    ...entries,
  ],
  edges: [{ id: 'writes', from: 'cli', to: 'log', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'A config change' },
    { role: 'danger', text: 'A refusal' },
    { role: 'secret', text: 'A secret reveal' },
  ],
  timeline: [],
  description:
    'The command-line tool writes every event to one log: config changes, refusals and secret reveals, each a line of its own kind.',
};
