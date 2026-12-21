/**
 * for-ai-agents, row `passkeyOnce`: a passkey approval signs one command together with its target; when the target
 * has changed by the time the command would run, the approval no longer matches, so it is void and nothing runs
 * (BRIEF facts sheet, AI shipped: agent/plans/PLAN-console-ai-*.md, "if the target changed, the approval is void").
 * Rows review r5: for-ai-agents r4 duplicated /ai r3 (the `approvals` picture, phone and two lanes). This row now has
 * its own picture of the void rule alone: the target as signed beside the target as it is now, one block changed,
 * the approval refused before it, and the command's run an EmptySlot `not-run`. `approvals` stays the /ai page's.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const BLOCKS = [0, 1, 2, 3] as const;
const CHANGED = 2;

export const scene: Scene = {
  id: 'agent-target-changed',
  w: 400,
  h: 225,
  nodes: [
    // The approval: the passkey signs the command and the target as it was then.
    {
      id: 'approval',
      kind: 'card',
      x: 16,
      y: 32,
      w: 144,
      h: 112,
      role: 'neutral',
      children: ['passkey', ...BLOCKS.map((i) => `signed-${i}`)],
    },
    { id: 'passkey', kind: 'key', x: 32, y: 48, size: 32, role: 'secret' },
    ...BLOCKS.map(
      (i): NodeSpec => ({
        id: `signed-${i}`,
        kind: 'block',
        x: 32 + i * 28,
        y: 108,
        role: 'neutral',
      })
    ),
    // The target now (production, live): one of its blocks changed since the approval.
    {
      id: 'target',
      kind: 'card',
      x: 240,
      y: 32,
      w: 144,
      h: 112,
      role: 'live',
      children: BLOCKS.map((i) => `now-${i}`),
    },
    ...BLOCKS.map(
      (i): NodeSpec => ({
        id: `now-${i}`,
        kind: 'block',
        x: 256 + i * 28,
        y: 108,
        role: i === CHANGED ? 'danger' : 'neutral',
        strong: i === CHANGED,
      })
    ),
    // The command's run: it does not happen.
    {
      id: 'run',
      kind: 'empty',
      x: 272,
      y: 168,
      w: 80,
      h: 40,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
    },
  ],
  edges: [
    {
      id: 'void',
      from: 'approval',
      to: 'target',
      means: 'denied',
      points: [
        { x: 160, y: 88 },
        { x: 228, y: 88 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'Passkey signs one command and its target' },
    { role: 'danger', mark: 'stop', text: 'Target changed since: the approval is void' },
    { role: 'neutral', empty: 'not-run', text: 'The command does not run' },
  ],
  timeline: [],
  description:
    'An approval card holds a passkey and the target as it was signed; beside it the target now has one changed block, so the approval stops before it and the command does not run.',
};
