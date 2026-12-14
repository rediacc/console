/**
 * for-ai-agents, row `oneShape`: several different commands, one reply shape, one parser. Without a terminal rdc
 * answers in JSON in the same envelope for every command (packages/cli output handling).
 * Rows review r3: not three identical rows any more (three different commands converge on one reply shape), and green
 * no longer means "the same": the only check is the parser reading every reply.
 * Level 2: the reply is a neutral card whose fields are the blue data; the replies are `moves-data`; check 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'agent-one-shape',
  w: 400,
  h: 225,
  nodes: [
    // Three different commands (different sizes, different command chips).
    { id: 'command-a', kind: 'window', x: 16, y: 16, w: 112, h: 56, role: 'neutral' },
    { id: 'command-b', kind: 'window', x: 16, y: 84, w: 80, h: 56, role: 'neutral' },
    { id: 'command-c', kind: 'window', x: 16, y: 152, w: 96, h: 56, role: 'neutral' },
    // One reply shape: the same fields in the same order.
    {
      id: 'reply',
      kind: 'card',
      x: 176,
      y: 56,
      w: 96,
      h: 112,
      role: 'neutral',
      children: ['field-1', 'field-2', 'field-3', 'field-4'],
    },
    { id: 'field-1', kind: 'line', x: 192, y: 80, to: [{ x: 256, y: 80 }], role: 'flow' },
    { id: 'field-2', kind: 'line', x: 192, y: 100, to: [{ x: 240, y: 100 }], role: 'flow' },
    { id: 'field-3', kind: 'line', x: 192, y: 120, to: [{ x: 248, y: 120 }], role: 'flow' },
    { id: 'field-4', kind: 'line', x: 192, y: 140, to: [{ x: 232, y: 140 }], role: 'flow' },
    // One parser reads every reply.
    {
      id: 'parser',
      kind: 'card',
      x: 320,
      y: 88,
      w: 64,
      h: 48,
      role: 'neutral',
      children: ['parsed'],
    },
    { id: 'parsed', kind: 'check', x: 340, y: 100, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'reply-a', from: 'command-a', to: 'reply', means: 'moves-data', side: 'right' },
    { id: 'reply-b', from: 'command-b', to: 'reply', means: 'moves-data', side: 'right' },
    { id: 'reply-c', from: 'command-c', to: 'reply', means: 'moves-data', side: 'right' },
    { id: 'read', from: 'reply', to: 'parser', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Different commands' },
    { role: 'flow', text: 'Every reply in the same JSON shape' },
    { role: 'pass', text: 'One parser reads them all' },
  ],
  timeline: [],
  description:
    'Three different commands each send their reply into one reply shape with the same fields in the same order, which one parser reads.',
};
