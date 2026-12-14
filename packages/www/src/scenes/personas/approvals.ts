/**
 * /ai page row `approvals`, the home page's third difference, and for-ai-agents row `passkeyOnce`: an approval signs
 * exactly one command, once, with a passkey, and is void if the target changed (BRIEF facts sheet, AI shipped:
 * agent/plans/PLAN-console-ai-*.md). Moved faithfully from build-diagrams.mjs: the same two rows, with colour-role
 * fixes only. Rows review r3: production is teal (live), not green; the passkey is the amber key (secrets and keys
 * only); the void lane ends on a null outcome instead of a red changed target; four legend lines cut to three.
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
    { id: 'ran', kind: 'check', x: 304, y: 48, role: 'pass' },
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
    { id: 'passkey-2', kind: 'key', x: 164, y: 140, role: 'neutral' },
    { id: 'void', kind: 'cross', x: 168, y: 172, role: 'danger' },
    {
      id: 'nothing-ran',
      kind: 'empty',
      x: 240,
      y: 136,
      w: 144,
      h: 64,
      role: 'neutral',
      outcome: 'none',
    },
  ],
  edges: [
    { id: 'wait', from: 'command', to: 'phone', role: 'neutral' },
    { id: 'run', from: 'phone', to: 'production', role: 'neutral' },
    { id: 'wait-2', from: 'command-2', to: 'phone-2', role: 'neutral' },
    { id: 'stopped', from: 'phone-2', to: 'nothing-ran', role: 'danger', outcome: 'none' },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: 'Passkey approves one command, once' },
    { role: 'pass', text: 'Ran once on production' },
    { role: 'danger', text: 'Target changed: approval void' },
  ],
  timeline: [],
  description:
    'A command waits for a passkey on a phone, then runs once on production; in the second row the target changed, so the approval is void and nothing runs.',
};
