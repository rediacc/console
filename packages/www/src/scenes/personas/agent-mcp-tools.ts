/**
 * for-ai-agents, row `listsTools`: the agent asks Rediacc's tool server (MCP) for its tools and gets the list back,
 * each tool with its inputs. Rows review r3: the abstract loop is now the ask and the answer, and the reply is no
 * longer teal (live means the running original only).
 * Level 2: the list is a neutral card holding the blue tool entries; the ask and the answer are `moves-data`.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const TOOLS = [96, 124, 152];

export const scene: Scene = {
  id: 'agent-mcp-tools',
  w: 400,
  h: 225,
  nodes: [
    // The agent and the tool server.
    { id: 'agent', kind: 'window', x: 16, y: 40, w: 96, h: 64, role: 'neutral' },
    { id: 'tool-server', kind: 'machine', x: 288, y: 40, w: 96, h: 64, role: 'neutral' },
    // The answer: the list of tools, each a tool with its inputs.
    {
      id: 'tool-list',
      kind: 'card',
      x: 152,
      y: 84,
      w: 96,
      h: 104,
      role: 'neutral',
      children: TOOLS.flatMap((_, i) => [`tool-${i}`, `tool-${i}-name`]),
    },
    ...TOOLS.flatMap((y, i) => [
      { id: `tool-${i}`, kind: 'block' as const, x: 164, y, role: 'flow' as const },
      {
        id: `tool-${i}-name`,
        kind: 'line' as const,
        x: 196,
        y: y + 8,
        to: [{ x: 232 - i * 8, y: y + 8 }],
        role: 'flow' as const,
      },
    ]),
  ],
  edges: [
    // The ask, then the list back to the agent.
    {
      id: 'ask',
      from: 'agent',
      to: 'tool-server',
      means: 'moves-data',
      points: [
        { x: 112, y: 56 },
        { x: 284, y: 56 },
      ],
    },
    {
      id: 'answer',
      from: 'tool-server',
      to: 'tool-list',
      means: 'moves-data',
      points: [
        { x: 336, y: 104 },
        { x: 336, y: 136 },
        { x: 252, y: 136 },
      ],
    },
    {
      id: 'received',
      from: 'tool-list',
      to: 'agent',
      means: 'moves-data',
      points: [
        { x: 152, y: 136 },
        { x: 64, y: 136 },
        { x: 64, y: 108 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: "The agent and Rediacc's tool server" },
    { role: 'flow', text: 'It asks, and the tool list comes back' },
  ],
  timeline: [],
  description:
    "An agent asks Rediacc's tool server for its tools; the server answers with a list of tools, each with its inputs, which comes back to the agent.",
};
