/**
 * for-ai-agents, row `listsTools`: Rediacc's tool server (MCP) offers tools, each with defined inputs, and the agent
 * calls one of them by name with those inputs filled. Rows review r3: the abstract loop is now the ask and the answer.
 * Rows review r5 (for-ai-agents r2): the ask-and-answer loop read as a generic request and response. The picture now
 * shows what the agent gets: a list of tools, each with its own number of input slots, and one tool called by name
 * with its inputs filled in (blue), the rest left as offered.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

/** Each tool: y, the length of its name, its number of inputs. */
const TOOLS = [
  { y: 36, name: 56, inputs: 2 },
  { y: 80, name: 40, inputs: 3 },
  { y: 124, name: 64, inputs: 1 },
  { y: 168, name: 48, inputs: 2 },
];
const CALLED = 1;

export const scene: Scene = {
  id: 'agent-mcp-tools',
  w: 400,
  h: 225,
  nodes: [
    // The agent.
    { id: 'agent', kind: 'window', x: 16, y: 72, w: 96, h: 64, role: 'neutral' },
    // Rediacc's tool server: its tools, each a name and its inputs.
    {
      id: 'tool-server',
      kind: 'card',
      x: 168,
      y: 20,
      w: 216,
      h: 184,
      role: 'neutral',
      children: TOOLS.flatMap((_, i) => [`tool-${i}-name`, `tool-${i}-inputs`]),
    },
    ...TOOLS.flatMap(({ y, name, inputs }, i): NodeSpec[] => [
      {
        id: `tool-${i}-name`,
        kind: 'line',
        x: 184,
        y: y + 12,
        to: [{ x: 184 + name, y: y + 12 }],
        role: 'neutral',
      },
      {
        id: `tool-${i}-inputs`,
        kind: 'row',
        x: 264,
        y,
        count: inputs,
        role: i === CALLED ? 'flow' : 'neutral',
      },
    ]),
  ],
  edges: [
    // The call: one tool, by name, its inputs filled.
    {
      id: 'call',
      from: 'agent',
      to: `tool-${CALLED}-name`,
      means: 'moves-data',
      points: [
        { x: 112, y: 92 },
        { x: 176, y: 92 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: "Rediacc's tools, each with its own inputs" },
    { role: 'flow', text: 'The agent calls one by name, inputs filled' },
  ],
  timeline: [],
  description:
    "An agent and Rediacc's tool server listing four tools, each with its own input slots; the agent calls one tool by name and its inputs are filled in.",
};
