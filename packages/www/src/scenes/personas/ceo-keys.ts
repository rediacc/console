/**
 * for-ceos, row `keysStayHome`: the company controls who can open its data. The keys are made on the company's side
 * and kept in its config; Rediacc's servers do not store them, so no vendor is asked for access (encryption facts:
 * the key lives in the customer's config). Drawn as two ways to the data: the company's config, holding the key,
 * opens it; a vendor, holding no key, is refused before it.
 * Rows review r4: for-ceos r2 repeated encryption r1 (a machine holding the key and the volume, the cloud outside).
 * The CEO angle is who gets in: two parties, one data. encryption keeps the key-in-the-machine picture.
 * Level 2: the vendor's try is `denied`; its missing key is an EmptySlot `no-access`; the key is secret (filled).
 * Rows review r5 (copy): "So there is no vendor to ask" became "So the vendor cannot open it" (legend and row body).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-keys',
  w: 400,
  h: 225,
  nodes: [
    // The company's config, holding the key.
    {
      id: 'company',
      kind: 'card',
      x: 16,
      y: 24,
      w: 112,
      h: 72,
      role: 'neutral',
      children: ['key'],
    },
    { id: 'key', kind: 'key', x: 56, y: 44, size: 32, role: 'secret' },
    // A vendor: no key.
    {
      id: 'vendor',
      kind: 'cloud',
      x: 16,
      y: 136,
      w: 112,
      h: 64,
      role: 'neutral',
      children: ['no-key'],
    },
    {
      id: 'no-key',
      kind: 'empty',
      x: 56,
      y: 164,
      w: 32,
      h: 24,
      role: 'neutral',
      outcome: 'none',
      meaning: 'no-access',
    },
    // The company's data, locked.
    { id: 'data', kind: 'store', x: 240, y: 80, w: 144, h: 64, role: 'live', children: ['lock'] },
    { id: 'lock', kind: 'lock', x: 300, y: 104, size: 24, role: 'secret' },
  ],
  edges: [
    {
      id: 'opens',
      from: 'company',
      to: 'data',
      means: 'links',
      points: [
        { x: 128, y: 60 },
        { x: 192, y: 60 },
        { x: 192, y: 96 },
        { x: 236, y: 96 },
      ],
    },
    {
      id: 'vendor-try',
      from: 'vendor',
      to: 'data',
      means: 'denied',
      points: [
        { x: 128, y: 168 },
        { x: 192, y: 168 },
        { x: 192, y: 128 },
        { x: 228, y: 128 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: "Keys made and kept in your company's config" },
    { role: 'neutral', empty: 'no-access', text: 'A vendor holds no key' },
    { role: 'danger', mark: 'stop', text: 'So the vendor cannot open it' },
  ],
  timeline: [],
  description:
    "The company's config holds the key and reaches its locked data; a vendor below holds no key, and its way to the data is refused before it gets there.",
};
