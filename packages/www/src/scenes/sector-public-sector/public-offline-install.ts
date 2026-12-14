/**
 * public-sector, row `offlineInstall`: an air-gapped machine installs from a signed bundle built on a machine with
 * internet access; the install verifies the bundle first and calls nothing upstream. Upgrades come the same way.
 * Sources: src/content/docs/en/on-premise-offline.md (steps 1 and 2, the Upgrade line);
 * packages/cli/src/services/server/install.ts (AIR-GAPPED: "the bundle is verified before anything else and nothing
 * reaches the network").
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'public-offline-install',
  w: 400,
  h: 225,
  nodes: [
    // Outside: the internet, and a connected machine that builds the bundle.
    { id: 'internet', kind: 'cloud', x: 16, y: 24, w: 96, h: 56, role: 'neutral' },
    { id: 'builder', kind: 'machine', x: 16, y: 136, w: 96, h: 64, role: 'neutral' },
    // Inside: the institution's network with no internet link, and the server installed there.
    {
      id: 'institution',
      kind: 'region',
      x: 176,
      y: 16,
      w: 208,
      h: 192,
      role: 'neutral',
      children: ['server', 'verified'],
    },
    {
      id: 'server',
      kind: 'machine',
      x: 256,
      y: 32,
      w: 96,
      h: 64,
      role: 'live',
    },
    // The check sits under the server, beside the incoming bundle, clear of the machine's slots (round 1 review).
    { id: 'verified', kind: 'check', x: 320, y: 116, size: 20, role: 'pass' },
  ],
  edges: [
    // The bundle is carried in.
    {
      id: 'bundle',
      from: 'builder',
      to: 'server',
      means: 'moves-data',
      points: [
        { x: 112, y: 168 },
        { x: 304, y: 168 },
        { x: 304, y: 100 },
      ],
    },
    // The install calls nothing outside.
    {
      id: 'no-call',
      from: 'server',
      to: 'internet',
      means: 'denied',
      points: [
        { x: 256, y: 52 },
        { x: 124, y: 52 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'flow', mark: 'arrow', text: 'A signed bundle, built online, carried in' },
    { role: 'pass', mark: 'tick', text: 'Bundle verified, server installed' },
    { role: 'danger', mark: 'stop', text: 'The install calls nothing outside' },
  ],
  timeline: [],
  description:
    "A connected machine outside sends a bundle into the institution's network to a server there, with a check beside it; the server's line towards the internet stops short, refused.",
};
