/**
 * vulnerability-management, row `promote`: the tested copy goes live on one passkey, and production's old data is
 * kept as a backup copy. Rows review r3: re-angled to what happens to the old data. Rows review r4: the passkey was
 * claimed but not drawn, and the backup arrow was solid; the passkey now sits on the step to production, and the old
 * data is kept with the kit's creates-copy (dashed). Row heading per the r4 rewrite. Rows review r5: the backup hung
 * off the new production; the picture now has two rows, the swap on top (tested copy, passkey, production) and,
 * below, the production from before the swap with its data kept as the backup copy.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'promote-keeps-old',
  w: 400,
  h: 225,
  nodes: [
    // The swap: the tested copy goes live on one passkey.
    { id: 'tested', kind: 'card', x: 16, y: 32, w: 112, h: 56, role: 'copy' },
    { id: 'passkey', kind: 'key', x: 188, y: 48, size: 24, role: 'secret' },
    { id: 'production', kind: 'card', x: 272, y: 32, w: 112, h: 56, role: 'live' },
    // The production from before the swap, and its data kept as a backup copy.
    { id: 'old', kind: 'card', x: 16, y: 144, w: 112, h: 56, role: 'neutral' },
    { id: 'backup', kind: 'store', x: 272, y: 144, w: 112, h: 56, role: 'copy' },
  ],
  edges: [
    { id: 'promote', from: 'tested', to: 'production', means: 'moves-data' },
    { id: 'keep', from: 'old', to: 'backup', means: 'creates-copy' },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'One passkey, then the tested copy goes live' },
    { role: 'neutral', text: 'Production as it was before the swap' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'Its old data stays as a backup' },
  ],
  timeline: [],
  description:
    'Top: a tested copy goes live as production on one passkey, drawn on the step. Below: the production from before the swap, whose data is kept as a backup copy.',
};
