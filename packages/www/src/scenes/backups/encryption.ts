/**
 * encryption, row `key` (the page's mechanism picture), the home of "the key is the customer's, not Rediacc's": the
 * key is kept in the customer's config and locks the repository's volume on the customer's machine; Rediacc's servers
 * store no readable key (an empty slot). Rows review r3: "not ours is not drawn (no keyless Rediacc server)". Now the Rediacc
 * side is drawn, outside the customer's side, holding nothing. The store that cannot read the data is the `backups`
 * row's picture (its one home). Rows review r4 (one minus box, three meanings): the empty slot at Rediacc names its
 * meaning, `nothing` (no readable key stored there), with its own legend swatch; the key unlocks the volume by a plain link.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'encryption',
  w: 400,
  h: 225,
  nodes: [
    // The customer side: the config with the key, and the machine with the locked volume.
    {
      id: 'yours',
      kind: 'region',
      x: 16,
      y: 24,
      w: 232,
      h: 176,
      role: 'neutral',
      children: ['config', 'key', 'volume', 'volume-lock'],
    },
    { id: 'config', kind: 'card', x: 32, y: 48, w: 80, h: 48, role: 'neutral', children: ['key'] },
    { id: 'key', kind: 'key', x: 60, y: 60, size: 24, role: 'secret' },
    {
      id: 'volume',
      kind: 'card',
      x: 136,
      y: 112,
      w: 96,
      h: 72,
      role: 'live',
      children: ['volume-lock'],
    },
    { id: 'volume-lock', kind: 'lock', x: 172, y: 136, size: 24, role: 'secret' },
    // Rediacc's servers: no key.
    {
      id: 'rediacc',
      kind: 'cloud',
      x: 280,
      y: 72,
      w: 104,
      h: 72,
      role: 'neutral',
      children: ['no-key'],
    },
    {
      id: 'no-key',
      kind: 'empty',
      x: 320,
      y: 100,
      w: 24,
      h: 24,
      role: 'neutral',
      outcome: 'none',
      meaning: 'nothing',
    },
  ],
  edges: [
    {
      id: 'unlocks',
      from: 'config',
      to: 'volume',
      means: 'links',
      points: [
        { x: 72, y: 96 },
        { x: 72, y: 148 },
        { x: 132, y: 148 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'Your key, kept in your config' },
    { role: 'live', text: 'Your volume, locked with it' },
    { role: 'neutral', empty: 'nothing', text: "Rediacc's servers: no readable key" },
  ],
  timeline: [],
  description:
    "On your side, the key in your config locks your repository's volume on your machine; outside it, Rediacc's servers store no readable key, shown as an empty slot.",
};
