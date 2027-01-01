/**
 * for-ctos, row `exitIsCopy`: the data is a standard Linux disk image (LUKS on btrfs), so it moves to another provider
 * as it is: nothing is converted or rebuilt on the way. Source: the encryption and vendor-lock-in facts (LUKS on btrfs,
 * both built into Linux).
 * Rows review r4: for-ctos r3 repeated vendor-lock-in r2 (open the image with the standard tools), and "not ours" was
 * not drawn. The CTO angle: the exit. The same locked image at one provider and, copied as it is, at the next; the
 * conversion step between them is an EmptySlot that never runs. vendor-lock-in keeps "open it without us".
 * Level 2: the locks are secret; the skipped step is `not-run`.
 * Rows review r5 (for-ctos r3): leaving was drawn as a purple copy; leaving is moving. The image now moves
 * (`moves-data`, blue) and arrives as the same teal image, the same lock and the same blocks at the next provider.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const image = (prefix: string, x: number, role: 'live') => [
  {
    id: `${prefix}-provider`,
    kind: 'region' as const,
    x,
    y: 24,
    w: 136,
    h: 120,
    role: 'neutral' as const,
    children: [`${prefix}-image`, `${prefix}-lock`, `${prefix}-data`],
  },
  { id: `${prefix}-image`, kind: 'card' as const, x: x + 16, y: 40, w: 104, h: 88, role },
  {
    id: `${prefix}-lock`,
    kind: 'lock' as const,
    x: x + 56,
    y: 52,
    size: 24,
    role: 'secret' as const,
  },
  { id: `${prefix}-data`, kind: 'row' as const, x: x + 28, y: 96, count: 3, role },
];

export const scene: Scene = {
  id: 'cto-provider-copy',
  w: 400,
  h: 225,
  nodes: [
    ...image('old', 16, 'live'),
    ...image('new', 248, 'live'),
    // The conversion a proprietary format would need: it never runs.
    {
      id: 'convert',
      kind: 'empty',
      x: 160,
      y: 164,
      w: 80,
      h: 40,
      role: 'neutral',
      outcome: 'none',
      meaning: 'not-run',
    },
  ],
  edges: [{ id: 'move', from: 'old-provider', to: 'new-provider', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'secret', mark: 'lock', text: 'LUKS on btrfs, both built into Linux' },
    { role: 'flow', mark: 'arrow', text: 'Moved to the next provider as it is' },
    { role: 'neutral', empty: 'not-run', text: 'Nothing converted or rebuilt' },
  ],
  timeline: [],
  description:
    'A locked disk image at one provider moves as it is to a second provider, where the same locked image arrives; the conversion step between them is an empty slot that never runs.',
};
