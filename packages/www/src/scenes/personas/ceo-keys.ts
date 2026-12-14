/**
 * for-ceos, row `keysStayHome`: the business outcome of keeping the keys: the company opens its own data, and a vendor
 * has no key, so there is nothing to ask a vendor for. Source: the encryption facts (keys made on the customer side
 * and kept in the config; the store sees only ciphertext).
 * Rows review r3: re-angled to a vendor-access outcome with its own composition (the locked store with a magnifier
 * was encryption's `backups` picture; "your key, not ours" is encryption's `key` row).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-keys',
  w: 400,
  h: 225,
  nodes: [
    // The company, with the key in its config.
    { id: 'company', kind: 'card', x: 16, y: 80, w: 96, h: 64, role: 'neutral', children: ['key'] },
    { id: 'key', kind: 'key', x: 52, y: 100, role: 'secret' },
    // The company's data: locked, opened by the company.
    {
      id: 'data',
      kind: 'card',
      x: 160,
      y: 80,
      w: 96,
      h: 64,
      role: 'neutral',
      children: ['lock', 'opened'],
    },
    { id: 'lock', kind: 'lock', x: 176, y: 100, size: 24, role: 'secret' },
    { id: 'opened', kind: 'check', x: 220, y: 104, role: 'pass' },
    // A vendor: no key, so its way in leads to nothing.
    { id: 'no-access', kind: 'empty', x: 272, y: 100, role: 'neutral', outcome: 'none' },
    { id: 'vendor', kind: 'cloud', x: 312, y: 84, w: 72, h: 56, role: 'neutral' },
  ],
  edges: [
    { id: 'opens', from: 'company', to: 'data', role: 'pass' },
    { id: 'vendor-try', from: 'vendor', to: 'no-access', role: 'neutral', outcome: 'none' },
  ],
  labels: [],
  legend: [
    { role: 'secret', text: "The key, kept in your company's config" },
    { role: 'pass', text: 'Your company opens its own data' },
    { role: 'neutral', text: 'A vendor holds no key: nothing to ask' },
  ],
  timeline: [],
  description:
    'A company holds the key and opens its own locked data; a vendor on the other side has no key, and its way in leads to an empty slot.',
};
