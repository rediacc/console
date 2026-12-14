/**
 * encryption, row `perRepo`: creating a repository makes a random key of its own; a fork is a copy of that
 * repository, so it uses the same key.
 * Rows review r3 (sonnet: the tree of keys was detail nobody needs): two repositories, one key each, and one fork
 * sharing its parent's key by a dashed (shared) link.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'repo-keys',
  w: 400,
  h: 225,
  nodes: [
    // A repository, its key and its fork, which shares the key.
    { id: 'repo-a', kind: 'card', x: 16, y: 32, w: 120, h: 56, role: 'live', children: ['lock-a'] },
    { id: 'lock-a', kind: 'lock', x: 96, y: 48, size: 24, role: 'secret' },
    { id: 'key-a', kind: 'key', x: 188, y: 48, size: 24, role: 'secret' },
    {
      id: 'fork',
      kind: 'card',
      x: 264,
      y: 32,
      w: 120,
      h: 56,
      role: 'copy',
      children: ['lock-fork'],
    },
    { id: 'lock-fork', kind: 'lock', x: 344, y: 48, size: 24, role: 'secret' },
    // Another repository: a key of its own.
    {
      id: 'repo-b',
      kind: 'card',
      x: 16,
      y: 136,
      w: 120,
      h: 56,
      role: 'live',
      children: ['lock-b'],
    },
    { id: 'lock-b', kind: 'lock', x: 96, y: 152, size: 24, role: 'secret' },
    { id: 'key-b', kind: 'key', x: 188, y: 152, size: 24, role: 'secret' },
  ],
  edges: [
    {
      id: 'key-a-repo',
      from: 'key-a',
      to: 'repo-a',
      role: 'neutral',
      line: 'dashed',
      head: false,
      side: 'left',
    },
    {
      id: 'key-a-fork',
      from: 'key-a',
      to: 'fork',
      role: 'neutral',
      line: 'dashed',
      head: false,
      side: 'right',
    },
    { id: 'key-b-repo', from: 'key-b', to: 'repo-b', role: 'neutral', head: false, side: 'left' },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: 'A random key for each new repository' },
    { role: 'live', text: 'Each repository, locked with its own key' },
    { role: 'copy', text: "A fork shares its parent's key" },
  ],
  timeline: [],
  description:
    "Two repositories, each locked with its own key; the first one's fork is locked with the same key, which the two share.",
};
