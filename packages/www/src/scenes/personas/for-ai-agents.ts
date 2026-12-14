/**
 * for-ai-agents mechanism: the order an agent's fix goes in. The agent tries the fix on a copy first; the command that
 * changes production waits for a person's passkey, which approves that command once (void if the target changed:
 * the `passkeyOnce` row's picture). Source: agent/plans/PLAN-console-ai-*.md (approvals), the fork facts.
 * Rows review r3: four legend lines cut to three; production teal, not green.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'for-ai-agents',
  w: 400,
  h: 225,
  nodes: [
    { id: 'agent', kind: 'window', x: 16, y: 80, w: 80, h: 64, role: 'neutral' },
    // First: the fix on a copy, checked.
    { id: 'copy', kind: 'card', x: 128, y: 88, w: 80, h: 48, role: 'copy', children: ['checked'] },
    { id: 'checked', kind: 'check', x: 160, y: 104, role: 'pass' },
    // Then: a person's passkey for the one production command.
    { id: 'phone', kind: 'phone', x: 240, y: 72, role: 'neutral', children: ['passkey'] },
    { id: 'passkey', kind: 'key', x: 252, y: 100, role: 'secret' },
    // Production.
    { id: 'production', kind: 'card', x: 320, y: 88, w: 64, h: 48, role: 'live' },
  ],
  edges: [
    { id: 'try', from: 'agent', to: 'copy', role: 'neutral' },
    { id: 'ask', from: 'copy', to: 'phone', role: 'neutral' },
    { id: 'run', from: 'phone', to: 'production', role: 'neutral' },
  ],
  labels: [],
  legend: [
    { role: 'copy', text: 'Fixes tried on a copy first' },
    { role: 'pass', text: 'Checked on the copy' },
    { role: 'secret', text: "Production waits for a person's passkey" },
  ],
  timeline: [],
  description:
    "An agent's fix goes to a copy first, where it is checked; the command for production then waits for a passkey on a person's phone before it reaches production.",
};
