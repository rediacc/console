/**
 * financial-services, row `ownMachines`: the applications and their data run on the institution's own machines,
 * and backups leave them, encrypted, for one or more stores the institution chooses, each a separate recovery
 * point. Sources: packages/www/src/content/docs/en/legal-nis2-dora.md (Third-party ICT risk: repository data stays
 * on the institution's infrastructure), docs/en/backup-destinations.md (a strategy writes to more than one store,
 * `customer-s3` included; each destination a separate recovery point) and docs/en/backup-restore-retention.md
 * (backups are encrypted before upload).
 * Sector review r2: "grey arrows and no store; the stores the institution chooses and the encryption are not drawn". Now blue
 * backup arrows (moves-data) leave the site for two locked stores; the account service stays in the row copy.
 * Angle against data-sovereignty (the key on the customer's side) and server-choice (own site or an EU cloud): here the
 * site keeps the data and the backups go only where the institution sends them.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'bank-own-machines',
  w: 400,
  h: 225,
  nodes: [
    // The institution's site: two machines running the applications with their data.
    {
      id: 'site',
      kind: 'region',
      x: 16,
      y: 24,
      w: 160,
      h: 176,
      role: 'neutral',
      children: ['app-a', 'app-b'],
    },
    { id: 'app-a', kind: 'machine', x: 48, y: 40, w: 96, h: 64, role: 'live' },
    { id: 'app-b', kind: 'machine', x: 48, y: 120, w: 96, h: 64, role: 'live' },
    // Two stores the institution chose, each locked: separate recovery points.
    { id: 'store-a', kind: 'store', x: 240, y: 40, w: 144, h: 56, role: 'neutral', lock: 'closed' },
    {
      id: 'store-b',
      kind: 'store',
      x: 240,
      y: 128,
      w: 144,
      h: 56,
      role: 'neutral',
      lock: 'closed',
    },
  ],
  edges: [
    { id: 'to-a', from: 'site', to: 'store-a', means: 'moves-data', side: 'right' },
    { id: 'to-b', from: 'site', to: 'store-b', means: 'moves-data', side: 'right' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Applications and their data, on your machines' },
    { role: 'flow', mark: 'arrow', text: 'Backups to one or more stores you choose' },
    { role: 'secret', mark: 'lock', text: 'Encrypted before they leave' },
  ],
  timeline: [],
  description:
    "The institution's site holds two machines running the applications with their data; blue backup arrows leave the site for two separate stores, each locked.",
};
