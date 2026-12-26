/**
 * for-ai-agents, row `checkOnCopy`: the agent forks the app, applies its fix on the copy and runs the health check
 * there, so a wrong fix costs a copy, while production keeps serving untouched. Source: the fork facts (BRIEF facts
 * sheet) and the AI approval flow (agent/plans/PLAN-console-ai-*.md).
 * Rows review r4: the fork was a solid arrow; level 2 makes it `creates-copy` (dashed purple). Check 24 units.
 * Rows review r5: "production -> purple copy -> check" was the composition of about eight rows, and the agent's
 * window meant "agent" here but "command" elsewhere. This row now proves its own clause, "a wrong fix costs a copy":
 * two fixes, each on its own copy; the wrong one fails its health check on its copy, the right one passes, and
 * production above is untouched by either. No agent window.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const TRIES = [
  { x: 16, ok: false },
  { x: 216, ok: true },
];

export const scene: Scene = {
  id: 'agent-fix-on-copy',
  w: 400,
  h: 225,
  nodes: [
    // Production, serving, untouched.
    { id: 'production', kind: 'card', x: 16, y: 20, w: 368, h: 48, role: 'live' },
    // Two fixes, each on its own copy, each with its health check.
    ...TRIES.flatMap(({ x, ok }, i): NodeSpec[] => [
      {
        id: `copy-${i}`,
        kind: 'card',
        x,
        y: 120,
        w: 168,
        h: 72,
        role: 'copy',
        children: [`fix-${i}`, `health-${i}`],
      },
      { id: `fix-${i}`, kind: 'block', x: x + 24, y: 144, role: 'copy', strong: true },
      ok
        ? { id: `health-${i}`, kind: 'check', x: x + 120, y: 140, size: 24, role: 'pass' }
        : { id: `health-${i}`, kind: 'cross', x: x + 120, y: 140, size: 24, role: 'danger' },
    ]),
  ],
  edges: TRIES.map(({ x }, i) => ({
    id: `fork-${i}`,
    from: 'production',
    to: `copy-${i}`,
    means: 'creates-copy' as const,
    atX: x + 84,
  })),
  labels: [],
  legend: [
    { role: 'copy', text: 'Each fix tried on its own copy' },
    { role: 'danger', mark: 'cross', text: 'A wrong fix fails and costs one copy' },
    { role: 'pass', mark: 'tick', text: 'The right fix passes its health check' },
  ],
  timeline: [],
  description:
    'Production across the top, untouched; below it two copies, each holding a fix: the wrong fix fails its health check on its copy, the right one passes.',
};
