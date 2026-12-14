/**
 * for-ctos, row `encryptedStore`: backups go to the hosted store by default, or to a bucket the customer registers;
 * either way only encrypted data arrives. Source: agent/plans/PLAN-backup-program.md (BYO storage, ciphertext only).
 * Rows review r4: "the two destinations look identical": the hosted store is now outside the customer's side (a
 * cloud) and the registered bucket sits inside it, beside the machine; each holds a lock, so "only encrypted data
 * arrives" is drawn (the round-4 legend named a secret nothing drew).
 * Level 2: the backups are `moves-data`; locks are secret (filled).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'cto-store-choice',
  w: 400,
  h: 225,
  nodes: [
    // The hosted store (the default), outside the customer's side.
    {
      id: 'hosted',
      kind: 'cloud',
      x: 264,
      y: 16,
      w: 120,
      h: 64,
      role: 'neutral',
      children: ['hosted-lock'],
    },
    { id: 'hosted-lock', kind: 'lock', x: 312, y: 40, size: 24, role: 'secret' },
    // The customer's side: the machine and the bucket they registered.
    {
      id: 'yours',
      kind: 'region',
      x: 16,
      y: 104,
      w: 368,
      h: 104,
      role: 'neutral',
      children: ['machine', 'own-bucket', 'bucket-lock'],
    },
    { id: 'machine', kind: 'machine', x: 32, y: 124, w: 96, h: 64, role: 'live' },
    { id: 'own-bucket', kind: 'store', x: 224, y: 128, w: 144, h: 56, role: 'neutral' },
    { id: 'bucket-lock', kind: 'lock', x: 284, y: 148, size: 24, role: 'secret' },
  ],
  edges: [
    {
      id: 'to-hosted',
      from: 'machine',
      to: 'hosted',
      means: 'moves-data',
      points: [
        { x: 80, y: 124 },
        { x: 80, y: 64 },
        { x: 260, y: 64 },
      ],
    },
    { id: 'to-bucket', from: 'machine', to: 'own-bucket', means: 'moves-data' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'Backups: hosted by default, or your bucket' },
    { role: 'secret', mark: 'lock', text: 'Only encrypted data arrives' },
    { role: 'neutral', text: 'Your side: your machine and your bucket' },
  ],
  timeline: [],
  description:
    "A machine on the customer's side sends backups either up to the hosted store outside or across to the customer's own bucket beside it; both hold only locked data.",
};
