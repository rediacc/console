/**
 * ai-pentesting, row `delete`: the repository's stored secrets are not copied, but a key built into an image comes
 * along. Rows review r3 (Sonnet): "could not tell what moved where"; the two sides now hold the same two slots, so
 * only the stored secret's slot differs. Rows review r4 (level 2): the empty slot says what it means (nothing
 * there), and the fork is the kit's creates-copy (dashed). Rows review r5: keys drawn inside the copy contradicted
 * the heading ("starts without your stored secrets"); the copy now holds the same app and an empty slot where each
 * stored key was, and no key at all. (Credentials built into an image still come along: the row body says so.)
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'secrets-stripped',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'repo',
      kind: 'card',
      x: 16,
      y: 40,
      w: 152,
      h: 144,
      role: 'live',
      children: ['key-a', 'key-b', 'app'],
    },
    // The repository's stored secrets.
    { id: 'key-a', kind: 'key', x: 36, y: 60, size: 24, role: 'secret' },
    { id: 'key-b', kind: 'key', x: 76, y: 60, size: 24, role: 'secret' },
    { id: 'app', kind: 'row', x: 36, y: 140, count: 4, role: 'live' },
    {
      id: 'copy',
      kind: 'card',
      x: 232,
      y: 40,
      w: 152,
      h: 144,
      role: 'copy',
      children: ['no-key-a', 'no-key-b', 'copy-app'],
    },
    // Where the stored secrets were: nothing.
    {
      id: 'no-key-a',
      kind: 'empty',
      x: 252,
      y: 60,
      w: 24,
      h: 24,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
    {
      id: 'no-key-b',
      kind: 'empty',
      x: 292,
      y: 60,
      w: 24,
      h: 24,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
    { id: 'copy-app', kind: 'row', x: 252, y: 140, count: 4, role: 'copy' },
  ],
  edges: [{ id: 'fork', from: 'repo', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: "The repository's stored secrets" },
    { role: 'neutral', empty: 'nothing', text: 'The copy starts without them' },
    { role: 'copy', text: 'The test copy: the same app' },
  ],
  timeline: [],
  description:
    'The repository holds two stored keys and its app; its test copy has the same app, and an empty slot where each stored key was.',
};
