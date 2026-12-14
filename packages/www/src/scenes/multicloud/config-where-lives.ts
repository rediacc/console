/**
 * data-sovereignty, row `prove`: for a synced config, one command shows the data region it is stored in (rdc config
 * show prints `dataRegion`, packages/cli/src/commands/config.ts; the region is chosen at sign-up and is permanent,
 * packages/www/src/content/docs/en/data-regions.md).
 * Rows review r3 (data-sovereignty R3): one claim (the region); the hidden secrets and the reveal are gone.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'config-where-lives',
  w: 400,
  h: 225,
  nodes: [
    { id: 'command', kind: 'window', x: 16, y: 80, w: 96, h: 64, role: 'neutral' },
    {
      id: 'region',
      kind: 'region',
      x: 184,
      y: 40,
      w: 200,
      h: 144,
      role: 'neutral',
      children: ['config', 'place'],
    },
    { id: 'config', kind: 'card', x: 208, y: 88, w: 112, h: 48, role: 'live' },
    { id: 'place', kind: 'pin', x: 344, y: 56, size: 24, role: 'flow' },
  ],
  edges: [{ id: 'show', from: 'command', to: 'region', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Your config, synced to your account' },
    { role: 'neutral', text: 'The data region it is stored in' },
    { role: 'flow', text: 'One command shows that region' },
  ],
  timeline: [],
  description:
    'One command points at the data region that holds a synced config, marked with a pin.',
};
