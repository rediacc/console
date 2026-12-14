/**
 * environment-cloning, row `perTask` (also the for-devops page's mechanism picture): every developer works on a copy
 * of their own, made from the original, which keeps serving. Rows review r4: "ten copies" was drawn as two, and the
 * shared-blocks claim repeated infrastructure-costs (its home, row `changes`); this row is re-angled to one copy per
 * developer with the original serving, the copies drawn with the kit's creates-copy (dashed). Rows review r5: the
 * teal original had a green legend swatch; it is now teal (live).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'for-devops',
  w: 400,
  h: 225,
  nodes: [
    // The original keeps serving.
    {
      id: 'original',
      kind: 'card',
      x: 16,
      y: 84,
      w: 112,
      h: 56,
      role: 'live',
      children: ['serving'],
    },
    { id: 'serving', kind: 'check', x: 88, y: 100, size: 24, role: 'pass' },
    // A copy per developer, each with that developer's own workspace beside it.
    { id: 'copy-a', kind: 'card', x: 192, y: 24, w: 88, h: 48, role: 'copy' },
    { id: 'copy-b', kind: 'card', x: 192, y: 88, w: 88, h: 48, role: 'copy' },
    { id: 'copy-c', kind: 'card', x: 192, y: 152, w: 88, h: 48, role: 'copy' },
    { id: 'dev-a', kind: 'window', x: 320, y: 24, w: 64, h: 48, role: 'neutral' },
    { id: 'dev-b', kind: 'window', x: 320, y: 88, w: 64, h: 48, role: 'neutral' },
    { id: 'dev-c', kind: 'window', x: 320, y: 152, w: 64, h: 48, role: 'neutral' },
  ],
  edges: [
    { id: 'copy-a-make', from: 'original', to: 'copy-a', means: 'creates-copy', side: 'right' },
    { id: 'copy-b-make', from: 'original', to: 'copy-b', means: 'creates-copy', side: 'right' },
    { id: 'copy-c-make', from: 'original', to: 'copy-c', means: 'creates-copy', side: 'right' },
    { id: 'dev-a-works', from: 'dev-a', to: 'copy-a', means: 'links' },
    { id: 'dev-b-works', from: 'dev-b', to: 'copy-b', means: 'links' },
    { id: 'dev-c-works', from: 'dev-c', to: 'copy-c', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'The original keeps serving' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'A copy of its own per developer' },
    { role: 'neutral', mark: 'window', text: "Each developer's own workspace" },
  ],
  timeline: [],
  description:
    'The original, still serving, with three copies made from it; each copy is linked to one developer, and no copy is shared.',
};
