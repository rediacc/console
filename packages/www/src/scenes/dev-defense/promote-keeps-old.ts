/**
 * vulnerability-management, row `promote`: the tested copy goes live on one passkey, and production's old data is
 * kept as a backup copy. Rows review r3: re-angled to what happens to the old data. Rows review r4: the passkey was
 * claimed but not drawn, and the backup arrow was solid; the passkey now sits on the step to production, and the old
 * data is kept with the kit's creates-copy (dashed). Row heading per the r4 rewrite.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'promote-keeps-old',
  w: 400,
  h: 225,
  nodes: [
    { id: 'tested', kind: 'card', x: 16, y: 56, w: 112, h: 56, role: 'copy' },
    // One passkey approves the step to production.
    { id: 'passkey', kind: 'key', x: 188, y: 72, size: 24, role: 'secret' },
    { id: 'production', kind: 'card', x: 272, y: 56, w: 112, h: 56, role: 'live' },
    { id: 'old', kind: 'store', x: 256, y: 152, w: 128, h: 56, role: 'copy' },
  ],
  edges: [
    { id: 'promote', from: 'tested', to: 'production', means: 'moves-data' },
    { id: 'keep', from: 'production', to: 'old', means: 'creates-copy', atX: 328 },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: 'One passkey approves going live' },
    { role: 'flow', text: 'The tested copy goes live' },
    { role: 'copy', line: 'dashed', text: 'The old data stays as a backup' },
  ],
  timeline: [],
  description:
    "A tested copy goes live in production on one passkey, drawn on the step, and production's old data goes down into a kept backup copy.",
};
