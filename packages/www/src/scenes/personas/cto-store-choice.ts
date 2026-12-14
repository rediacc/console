/**
 * for-ctos, row `encryptedStore`: backups go, encrypted, to the hosted store by default or to a bucket the customer
 * registers. Source: agent/plans/PLAN-backup-program.md (hosted store, registered buckets; the store sees only
 * ciphertext). Rows review r3: one claim (where the backups go); "only changed pieces" is the backup pages' claim and
 * "the store cannot read it" is encryption's (one home per claim).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cto-store-choice',
  w: 400,
  h: 225,
  nodes: [
    { id: 'machine', kind: 'machine', x: 16, y: 80, w: 96, h: 64, role: 'live' },
    // Two homes for the same backups, both locked.
    { id: 'hosted', kind: 'store', x: 240, y: 32, w: 144, h: 56, role: 'neutral', lock: 'closed' },
    {
      id: 'own-bucket',
      kind: 'store',
      x: 240,
      y: 136,
      w: 144,
      h: 56,
      role: 'neutral',
      lock: 'closed',
    },
  ],
  edges: [
    { id: 'to-hosted', from: 'machine', to: 'hosted', role: 'flow', side: 'right' },
    { id: 'to-bucket', from: 'machine', to: 'own-bucket', role: 'flow', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'Backups leave the machine' },
    { role: 'secret', text: 'Encrypted: only locked data arrives' },
    { role: 'neutral', text: 'The hosted store, or your own bucket' },
  ],
  timeline: [],
  description:
    "Backups leave the machine for one of two stores, the hosted store or the customer's own bucket; both hold only locked data.",
};
