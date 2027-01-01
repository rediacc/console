/**
 * public-sector, row `licenseByHand`: an install with no internet renews its certificate by a signed file moved by
 * hand (USB or encrypted email): a renewal request out to the portal, the new certificate back; the install keeps
 * issuing licenses while the file is in transit. Source: src/content/docs/en/license-chain-air-gapped.md (Renew a
 * certificate offline, steps 1 to 5, and "The install keeps issuing licenses while the file is in transit").
 * Round 1 review: no solid line crosses the network's edge. Each file is drawn on both sides of the edge (a
 * block handed over inside, the same block picked up outside). Round 2 review: the carry between them is a dashed
 * flow line across the edge (by hand, not a live link), and the legend names how (USB or encrypted email) and
 * where the file goes (Rediacc's portal). Pictures hold no text, so the names live in the legend and the alt.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'public-license-by-hand',
  w: 400,
  h: 225,
  nodes: [
    // The institution's network: its account server, the files at its edge, and a machine it licenses.
    {
      id: 'institution',
      kind: 'region',
      x: 16,
      y: 16,
      w: 192,
      h: 192,
      role: 'neutral',
      children: ['account-server', 'request-in', 'cert-in', 'app', 'licensed'],
    },
    { id: 'account-server', kind: 'machine', x: 32, y: 32, w: 96, h: 64, role: 'live' },
    { id: 'request-in', kind: 'block', x: 164, y: 36, role: 'flow' },
    { id: 'cert-in', kind: 'block', x: 164, y: 72, role: 'flow' },
    {
      id: 'app',
      kind: 'machine',
      x: 32,
      y: 128,
      w: 96,
      h: 64,
      role: 'live',
    },
    // Its license, checked: beside the machine, clear of its slots.
    { id: 'licensed', kind: 'check', x: 144, y: 148, size: 20, role: 'pass' },
    // Outside: the same files, carried across, and the portal on a connected machine.
    { id: 'request-out', kind: 'block', x: 232, y: 36, role: 'flow' },
    { id: 'cert-out', kind: 'block', x: 232, y: 72, role: 'flow' },
    { id: 'portal', kind: 'cloud', x: 288, y: 36, w: 96, h: 56, role: 'neutral' },
    // The hand carry across the network's edge: dashed, a file moved by hand, not a live link.
    {
      id: 'carry-out',
      kind: 'line',
      x: 188,
      y: 48,
      to: [{ x: 228, y: 48 }],
      role: 'flow',
      line: 'dashed',
    },
    {
      id: 'carry-back',
      kind: 'line',
      x: 228,
      y: 80,
      to: [{ x: 188, y: 80 }],
      role: 'flow',
      line: 'dashed',
    },
  ],
  edges: [
    // The renewal request: handed to the edge inside, taken to the portal outside.
    {
      id: 'request',
      from: 'account-server',
      to: 'request-in',
      means: 'moves-data',
      points: [
        { x: 128, y: 48 },
        { x: 160, y: 48 },
      ],
    },
    {
      id: 'request-on',
      from: 'request-out',
      to: 'portal',
      means: 'moves-data',
      points: [
        { x: 252, y: 48 },
        { x: 284, y: 48 },
      ],
    },
    // The new certificate: from the portal to the edge outside, from the edge to the server inside.
    {
      id: 'certificate',
      from: 'portal',
      to: 'cert-out',
      means: 'moves-data',
      points: [
        { x: 288, y: 80 },
        { x: 256, y: 80 },
      ],
    },
    {
      id: 'certificate-on',
      from: 'cert-in',
      to: 'account-server',
      means: 'moves-data',
      points: [
        { x: 164, y: 80 },
        { x: 132, y: 80 },
      ],
    },
    // Meanwhile the account server keeps licensing its machines.
    { id: 'issues', from: 'account-server', to: 'app', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'block', text: "A signed file, to and from Rediacc's portal" },
    { role: 'flow', mark: 'block', line: 'dashed', text: 'Carried by USB or encrypted email' },
    { role: 'pass', mark: 'tick', text: 'Licenses keep being issued meanwhile' },
  ],
  timeline: [],
  description:
    "Inside the institution's network the account server hands a renewal file to the network's edge; a dashed line, the file carried by hand on USB or by encrypted email, crosses to Rediacc's portal on a connected machine outside, and the new certificate comes back the same way, while the machine below keeps its license, checked.",
};
