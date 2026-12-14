/**
 * ai-pentesting, row `delete`: the repository's stored secrets are not copied, but a key built into an image comes
 * along. Rows review r3 (Sonnet): "could not tell what moved where"; the two sides now hold the same two slots, so
 * only the stored secret's slot differs. Rows review r4 (level 2): the empty slot says what it means (nothing
 * there), and the fork is the kit's creates-copy (dashed).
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
      children: ['stored', 'repo-image', 'repo-image-key'],
    },
    { id: 'stored', kind: 'key', x: 32, y: 56, role: 'secret' },
    { id: 'repo-image', kind: 'card', x: 32, y: 108, w: 120, h: 60, role: 'live' },
    { id: 'repo-image-key', kind: 'key', x: 112, y: 124, role: 'secret' },
    {
      id: 'copy',
      kind: 'card',
      x: 232,
      y: 40,
      w: 152,
      h: 144,
      role: 'copy',
      children: ['not-copied', 'copy-image', 'copy-image-key'],
    },
    {
      id: 'not-copied',
      kind: 'empty',
      x: 248,
      y: 56,
      w: 24,
      h: 24,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
    { id: 'copy-image', kind: 'card', x: 248, y: 108, w: 120, h: 60, role: 'copy' },
    { id: 'copy-image-key', kind: 'key', x: 328, y: 124, role: 'secret' },
  ],
  edges: [{ id: 'fork', from: 'repo', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'secret', text: 'Keys: stored, or built into an image' },
    { role: 'neutral', empty: 'nothing', text: 'Stored keys do not reach the copy' },
    { role: 'copy', text: 'The test copy' },
  ],
  timeline: [],
  description:
    'The repository holds a stored key and an image with a key inside; its test copy has the image and its key, and an empty slot where the stored key was.',
};
