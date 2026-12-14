/**
 * public-sector, row `licenseByHand`: an install with no internet renews its certificate by a signed file moved by
 * hand (USB or encrypted email): a renewal request out to the portal, the new certificate back; the install keeps
 * issuing licenses while the file is in transit. Source: src/content/docs/en/license-chain-air-gapped.md (Renew a
 * certificate offline, steps 1 to 5, and "The install keeps issuing licenses while the file is in transit").
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'public-license-by-hand',
  w: 400,
  h: 225,
  nodes: [
    // The institution's network: its account server and a machine it licenses.
    {
      id: 'institution',
      kind: 'region',
      x: 16,
      y: 16,
      w: 176,
      h: 192,
      role: 'neutral',
      children: ['account-server', 'app', 'licensed'],
    },
    { id: 'account-server', kind: 'machine', x: 48, y: 32, w: 96, h: 64, role: 'live' },
    {
      id: 'app',
      kind: 'machine',
      x: 48,
      y: 128,
      w: 96,
      h: 64,
      role: 'live',
      children: ['licensed'],
    },
    { id: 'licensed', kind: 'check', x: 88, y: 148, size: 20, role: 'pass' },
    // The portal, outside.
    { id: 'portal', kind: 'cloud', x: 288, y: 36, w: 96, h: 56, role: 'neutral' },
  ],
  edges: [
    // The renewal request goes out, the new certificate comes back: both as files carried by hand.
    {
      id: 'request',
      from: 'account-server',
      to: 'portal',
      means: 'moves-data',
      points: [
        { x: 144, y: 48 },
        { x: 284, y: 48 },
      ],
    },
    {
      id: 'certificate',
      from: 'portal',
      to: 'account-server',
      means: 'moves-data',
      points: [
        { x: 288, y: 80 },
        { x: 148, y: 80 },
      ],
    },
    // Meanwhile the account server keeps licensing its machines.
    { id: 'issues', from: 'account-server', to: 'app', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'Renewal file out, new certificate back, by hand' },
    { role: 'pass', mark: 'tick', text: 'Licenses keep being issued meanwhile' },
    { role: 'neutral', text: "The institution's network, no internet link" },
  ],
  timeline: [],
  description:
    "Inside the institution's network an account server sends a renewal file out to the portal and gets a new certificate back, while the machine below it keeps its license, checked.",
};
