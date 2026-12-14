/**
 * financial-services, row `ownMachines`: the applications and their data run on the institution's own machines, and
 * the Rediacc account service can be installed on a server of the institution too, so the whole set sits inside
 * the institution's site. Sources: packages/www/src/content/docs/en/legal-nis2-dora.md (Third-party ICT risk:
 * repository data stays on the institution's infrastructure; the account service may still need registering) and
 * docs/en/on-premise.md (`rdc server install`: account server, portal and CLI distribution on a machine the
 * customer controls).
 * Angle against data-sovereignty (the key on your side, Rediacc holds no access) and server-choice (own site or an
 * EU cloud): here nothing sits outside the site, the account service included.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'bank-own-machines',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'site',
      kind: 'region',
      x: 16,
      y: 16,
      w: 368,
      h: 192,
      role: 'neutral',
      children: ['account', 'app-a', 'app-b'],
    },
    // The account service, installed on the institution's own server.
    { id: 'account', kind: 'machine', x: 48, y: 80, w: 96, h: 64, role: 'neutral' },
    // The applications and their data.
    { id: 'app-a', kind: 'machine', x: 256, y: 36, w: 96, h: 64, role: 'live' },
    { id: 'app-b', kind: 'machine', x: 256, y: 124, w: 96, h: 64, role: 'live' },
  ],
  edges: [
    { id: 'to-a', from: 'account', to: 'app-a', means: 'links', side: 'right' },
    { id: 'to-b', from: 'account', to: 'app-b', means: 'links', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Your site, the account service included' },
    { role: 'live', text: 'Applications and their data, on your machines' },
  ],
  timeline: [],
  description:
    "One site holds everything: the account service on the institution's own server, linked to two machines that run the applications and hold their data.",
};
