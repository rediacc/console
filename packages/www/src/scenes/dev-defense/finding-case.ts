/**
 * continuous-security-testing, row `scanner`: an advisory opens a case, where a fix waits for a
 * person. Rows review r3: the row carried three claims (case, AI chat, scanner copy); it now carries one, and the
 * passkey (approvals' home is the /ai page) is no longer drawn here. Rows review r4 (level 2): the edge says what it
 * means (links), and the marks are 24 units.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'finding-case',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'container',
      kind: 'card',
      x: 16,
      y: 84,
      w: 96,
      h: 56,
      role: 'live',
      children: ['finding'],
    },
    { id: 'finding', kind: 'cross', x: 52, y: 100, size: 24, role: 'danger' },
    {
      id: 'case',
      kind: 'window',
      x: 176,
      y: 48,
      w: 192,
      h: 128,
      role: 'neutral',
      children: ['waits'],
    },
    { id: 'waits', kind: 'gap', x: 328, y: 144, w: 24, h: 24, role: 'warn' },
  ],
  edges: [{ id: 'opens', from: 'container', to: 'case', means: 'links' }],
  labels: [],
  legend: [
    { role: 'danger', mark: 'cross', text: 'A finding on a running container' },
    { role: 'neutral', mark: 'window', text: 'The advisory’s case, with its chat' },
    { role: 'warn', mark: 'pause', text: 'A fix waits for a person’s approval' },
  ],
  timeline: [],
  description:
    'A finding on a running container leads to a case window, and the fix in it is marked as waiting.',
};
