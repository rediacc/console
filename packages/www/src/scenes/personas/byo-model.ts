/**
 * /ai page row `byoModel`: bring your own model. Any provider (Anthropic or any OpenAI-compatible endpoint) plugs into
 * one socket on the console; the key stays in the customer's encrypted config and is never sent to Rediacc. Source:
 * BRIEF facts sheet, AI shipped (agent/plans/PLAN-console-ai-*.md). Moved faithfully from build-diagrams.mjs
 * (operator: "All is wonderful"): three providers, one socket, the key in a locked config, the way out closed;
 * colour-role fixes only (the closed way out is the kit's null outcome).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const PROVIDERS = [32, 92, 152];

export const scene: Scene = {
  id: 'byo-model',
  w: 400,
  h: 225,
  nodes: [
    // Three model providers.
    ...PROVIDERS.map((y, i) => ({
      id: `provider-${i}`,
      kind: 'card' as const,
      x: 16,
      y,
      w: 72,
      h: 40,
      role: 'neutral' as const,
    })),
    // The console, with one socket and the encrypted config holding the key.
    {
      id: 'console',
      kind: 'region',
      x: 128,
      y: 24,
      w: 192,
      h: 176,
      role: 'neutral',
      children: ['socket', 'config', 'key', 'config-lock'],
    },
    { id: 'socket', kind: 'card', x: 144, y: 92, w: 32, h: 40, role: 'flow' },
    { id: 'config', kind: 'card', x: 216, y: 72, w: 88, h: 80, role: 'neutral' },
    { id: 'config-lock', kind: 'lock', x: 228, y: 84, size: 20, role: 'neutral' },
    { id: 'key', kind: 'key', x: 248, y: 112, size: 32, role: 'secret' },
    // The way to Rediacc: nothing leaves.
    {
      id: 'nothing-sent',
      kind: 'empty',
      x: 344,
      y: 100,
      w: 24,
      h: 24,
      role: 'neutral',
      outcome: 'none',
    },
  ],
  edges: [
    ...PROVIDERS.map((_, i) => ({
      id: `plug-${i}`,
      from: `provider-${i}`,
      to: 'socket',
      role: 'flow' as const,
      side: 'right' as const,
    })),
    { id: 'no-key-out', from: 'config', to: 'nothing-sent', role: 'neutral', outcome: 'none' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'Any provider, one socket' },
    { role: 'secret', text: 'Key in your encrypted config' },
    { role: 'neutral', text: 'No key sent to Rediacc' },
  ],
  timeline: [],
  description:
    'Three model providers plug into one socket on the console, while the key stays in a locked config and the way out to Rediacc leads to nothing.',
};
