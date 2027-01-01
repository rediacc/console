/**
 * for-ctos, row `clusterMove`: agents run with fewer rights than people. Each command is classed as human or agent,
 * and an agent gets a reduced permission set. Rows review r3: one claim per row (the log is the audit-trail page's),
 * with the review's rewrite "Agents run with fewer rights than people".
 * Rows review r5 (for-ctos r4): a window meant "agent" here but "command" on every other page. The agent is now a
 * machine (where an agent runs), the person their phone; no window, so a window keeps meaning a command.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const AT = [128, 176, 224, 272, 320] as const;

export const scene: Scene = {
  id: 'agent-rights-log',
  w: 400,
  h: 225,
  nodes: [
    // A person's command (the person's phone): every right.
    { id: 'person', kind: 'phone', x: 40, y: 24, role: 'neutral' },
    ...AT.map((x, i) => ({
      id: `person-right-${i}`,
      kind: 'check' as const,
      x,
      y: 52,
      size: 24,
      role: 'pass' as const,
    })),
    // An agent's command (the machine the agent runs on): a reduced set.
    { id: 'agent', kind: 'machine', x: 16, y: 136, w: 96, h: 64, role: 'neutral' },
    ...AT.map((x, i) =>
      i < 2
        ? {
            id: `agent-right-${i}`,
            kind: 'check' as const,
            x,
            y: 156,
            size: 24,
            role: 'pass' as const,
          }
        : {
            id: `agent-right-${i}`,
            kind: 'cross' as const,
            x,
            y: 156,
            size: 24,
            role: 'danger' as const,
          }
    ),
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: "A person's phone, then an agent's machine" },
    { role: 'pass', mark: 'tick', text: 'Rights the command gets' },
    { role: 'danger', mark: 'cross', text: 'Withheld when an agent runs it' },
  ],
  timeline: [],
  description:
    "A person's phone, whose command gets five rights; below it an agent's machine, whose command gets two of them, and the other three are withheld.",
};
