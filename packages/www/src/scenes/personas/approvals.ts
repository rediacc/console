/**
 * /ai page row `approvals`: an approval signs
 * exactly one command, once, with a passkey, and is void if the target changed (BRIEF facts sheet, AI shipped:
 * agent/plans/PLAN-console-ai-*.md). Moved faithfully from build-diagrams.mjs: the same two rows, with colour-role
 * fixes only. Rows review r3: production is teal (live), not green; the passkey is the amber key (secrets and keys
 * only); the void lane ends on a null outcome instead of a red changed target; four legend lines cut to three.
 * Rows review r4 / level 2: the void lane's key is a filled secret key too (an outline read as waiting), and its red
 * arrow is `denied`: it stops before production with a stop mark instead of pointing into a box. Marks 20-24 units.
 * Rows review r5: for-ai-agents r4 showed this same picture; that row now has its own (agent-target-changed), so this
 * picture is the /ai page's alone.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'approvals',
  w: 400,
  h: 225,
  nodes: [
    // Row 1: the command waits, a person approves with a passkey, it runs once on production.
    { id: 'command', kind: 'window', x: 16, y: 24, w: 96, h: 64, role: 'neutral' },
    { id: 'phone', kind: 'phone', x: 152, y: 16, role: 'neutral', children: ['passkey'] },
    { id: 'passkey', kind: 'key', x: 164, y: 44, role: 'secret' },
    {
      id: 'production',
      kind: 'card',
      x: 240,
      y: 24,
      w: 144,
      h: 64,
      role: 'live',
      children: ['ran'],
    },
    { id: 'ran', kind: 'check', x: 300, y: 44, size: 24, role: 'pass' },
    // Row 2: the target changed, so the approval is void and nothing runs.
    { id: 'command-2', kind: 'window', x: 16, y: 136, w: 96, h: 64, role: 'neutral' },
    {
      id: 'phone-2',
      kind: 'phone',
      x: 152,
      y: 128,
      role: 'neutral',
      children: ['passkey-2', 'void'],
    },
    { id: 'passkey-2', kind: 'key', x: 164, y: 140, role: 'secret' },
    { id: 'void', kind: 'cross', x: 164, y: 176, size: 20, role: 'danger' },
    // The target: the void approval stops before it, so nothing runs.
    { id: 'production-2', kind: 'card', x: 240, y: 136, w: 144, h: 64, role: 'live' },
  ],
  edges: [
    { id: 'wait', from: 'command', to: 'phone', means: 'links' },
    { id: 'run', from: 'phone', to: 'production', means: 'links' },
    { id: 'wait-2', from: 'command-2', to: 'phone-2', means: 'links' },
    { id: 'stopped', from: 'phone-2', to: 'production-2', means: 'denied' },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: 'Passkey approves one command, once' },
    { role: 'pass', text: 'Ran once on production' },
    { role: 'danger', text: 'Target changed: approval void' },
  ],
  timeline: [],
  description:
    'A command waits for a passkey on a phone, then runs once on production; in the second row the target changed, so the approval is void and its arrow stops before production.',
};
