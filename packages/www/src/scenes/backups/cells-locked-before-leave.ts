/**
 * encryption, row `backups`, the home of "the store cannot read it": only encrypted pieces reach the backup store, and
 * reading them there, without the key, gives nothing readable.
 * Rows review r3: one home for "store can't read it" (this row); immutable-backups r2 is re-angled to "only what
 * changed", and the encryption mechanism to the key being the customer's, not Rediacc's.
 * Rows review r4 (one minus box, three meanings): "cannot read" is an EmptySlot of meaning `no-access` (a keyhole).
 * Rows review r5: "rows 1 and 3 repeat each other" (the customer's side with the key, the outside with an empty slot), and
 * "data leaves encrypted" was drawn three times. This row now has no key, no lock and no customer side: it is drawn from
 * the store's side. The store holds the pieces; read back out of it, they land in a window as a keyhole: nothing
 * readable.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const pieces: NodeSpec[] = [0, 1, 2].map((r) => ({
  id: `pieces-${r}`,
  kind: 'row',
  x: 36,
  y: 64 + r * 36,
  count: 5,
  role: 'neutral',
}));

export const scene: Scene = {
  id: 'cells-locked-before-leave',
  w: 400,
  h: 225,
  nodes: [
    // The backup store, holding only encrypted pieces.
    {
      id: 'store',
      kind: 'store',
      x: 16,
      y: 32,
      w: 172,
      h: 160,
      role: 'neutral',
      children: pieces.map((n) => n.id),
    },
    ...pieces,
    // Read back out of the store: nothing readable.
    {
      id: 'reader',
      kind: 'window',
      x: 264,
      y: 48,
      w: 120,
      h: 128,
      role: 'neutral',
      children: ['unread'],
    },
    {
      id: 'unread',
      kind: 'empty',
      x: 304,
      y: 108,
      w: 40,
      h: 52,
      role: 'neutral',
      outcome: 'none',
      meaning: 'no-access',
    },
  ],
  edges: [{ id: 'read', from: 'store', to: 'reader', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'The store holds only encrypted pieces' },
    { role: 'flow', mark: 'arrow', text: 'Read back out by the store' },
    { role: 'neutral', empty: 'no-access', text: 'Without your key: nothing readable' },
  ],
  timeline: [],
  description:
    'A backup store full of encrypted pieces; read back out of the store into a window, they give nothing readable, a keyhole: without your key the store cannot open them.',
};
