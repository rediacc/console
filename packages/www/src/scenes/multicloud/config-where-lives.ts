/**
 * data-sovereignty, row `prove`: a synced config is stored in the one data region picked at sign-up (EU, US or Asia
 * Pacific); one command shows which (rdc config show prints `dataRegion`, packages/cli/src/commands/config.ts). The
 * other regions hold none of it: packages/www/src/content/docs/en/data-regions.md ("an account is created in one
 * data region, and all of its data stays there"; "no cross-region queries or data flows").
 * Rows review r4 (data-sovereignty r3): no region was named and the blue pin was decoration. Now the region is a
 * tile among the three, the one holding the config, named in the legend (e.g. EU); no blue component.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'config-where-lives',
  w: 400,
  h: 225,
  nodes: [
    { id: 'command', kind: 'window', x: 16, y: 16, w: 96, h: 64, role: 'neutral' },
    // The region picked at sign-up: it holds the config.
    {
      id: 'picked',
      kind: 'region',
      x: 160,
      y: 16,
      w: 224,
      h: 64,
      role: 'neutral',
      children: ['config'],
    },
    { id: 'config', kind: 'card', x: 176, y: 28, w: 112, h: 40, role: 'live' },
    // The two other regions: none of it.
    {
      id: 'other-a',
      kind: 'region',
      x: 160,
      y: 100,
      w: 224,
      h: 48,
      role: 'neutral',
      children: ['none-a'],
    },
    {
      id: 'none-a',
      kind: 'empty',
      x: 180,
      y: 112,
      w: 24,
      h: 24,
      outcome: 'none',
      meaning: 'nothing',
      role: 'neutral',
    },
    {
      id: 'other-b',
      kind: 'region',
      x: 160,
      y: 160,
      w: 224,
      h: 48,
      role: 'neutral',
      children: ['none-b'],
    },
    {
      id: 'none-b',
      kind: 'empty',
      x: 180,
      y: 172,
      w: 24,
      h: 24,
      outcome: 'none',
      meaning: 'nothing',
      role: 'neutral',
    },
  ],
  edges: [{ id: 'show', from: 'command', to: 'picked', means: 'links' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Your config, in your region, e.g. EU' },
    { role: 'neutral', empty: 'nothing', text: 'The other regions hold none of it' },
    { role: 'neutral', text: 'One command shows which region' },
  ],
  timeline: [],
  description:
    'Three data regions: the one picked at sign-up, for example EU, holds the synced config, and the other two hold nothing; one command points at the region that holds it.',
};
