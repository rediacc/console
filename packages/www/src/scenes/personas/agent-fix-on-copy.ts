/**
 * for-ai-agents, row `checkOnCopy`: the agent forks the app, applies its fix on the copy and runs the health check
 * there, while production keeps serving untouched. Source: the fork facts (BRIEF facts sheet) and the AI approval
 * flow (agent/plans/PLAN-console-ai-*.md).
 * Rows review r4: the fork was a solid arrow; level 2 makes it `creates-copy` (dashed purple). Check 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'agent-fix-on-copy',
  w: 400,
  h: 225,
  nodes: [
    // The agent.
    { id: 'agent', kind: 'window', x: 16, y: 120, w: 96, h: 64, role: 'neutral' },
    // Production, serving, untouched.
    { id: 'production', kind: 'card', x: 200, y: 32, w: 184, h: 48, role: 'live' },
    // The copy: the fix (filled block) and its passed health check.
    {
      id: 'copy',
      kind: 'card',
      x: 200,
      y: 128,
      w: 184,
      h: 48,
      role: 'copy',
      children: ['fix', 'healthy'],
    },
    { id: 'fix', kind: 'block', x: 220, y: 144, role: 'copy', strong: true },
    { id: 'healthy', kind: 'check', x: 348, y: 140, size: 24, role: 'pass' },
  ],
  edges: [
    { id: 'fork', from: 'production', to: 'copy', means: 'creates-copy', atX: 292 },
    { id: 'apply', from: 'agent', to: 'copy', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'copy', text: 'The fix, tried on a copy' },
    { role: 'pass', text: 'Health check passes on the copy' },
    { role: 'live', text: 'Production keeps serving, untouched' },
  ],
  timeline: [],
  description:
    'An agent applies its fix to a copy forked from production; the copy holds the fix and passes its health check, while production above is untouched.',
};
