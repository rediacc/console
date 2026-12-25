/**
 * data-sovereignty, row `keys` (the page's mechanism picture): the repository key is kept in the customer's
 * config, and Rediacc stores no readable key to the repositories (packages/www/src/content/docs/en/
 * data-regions.md: the hosted command service receives only the keys of the parts it opens).
 * Rows review r4 (data-sovereignty r1, the only fail): "holds no key" drew no key. Now the key is drawn on the
 * customer's side, and Rediacc holds a no-access slot (a keyhole, not a bare minus). Angle against encryption r1
 * (the home of "the customer's key opens it, not Rediacc's"): this is the vendor-access outcome, top and bottom, many repositories
 * and one key, no locked volume.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const REPO_X = [136, 216, 296] as const;

export const scene: Scene = {
  id: 'data-sovereignty',
  w: 400,
  h: 225,
  nodes: [
    // Rediacc's side: nothing that opens anything.
    {
      id: 'rediacc',
      kind: 'cloud',
      x: 144,
      y: 16,
      w: 112,
      h: 64,
      role: 'neutral',
      children: ['no-access'],
    },
    {
      id: 'no-access',
      kind: 'empty',
      x: 188,
      y: 36,
      w: 24,
      h: 24,
      outcome: 'none',
      meaning: 'no-access',
      role: 'neutral',
    },
    // The customer's side: the key, and the repositories on their machines.
    {
      id: 'yours',
      kind: 'region',
      x: 16,
      y: 104,
      w: 368,
      h: 104,
      role: 'neutral',
      children: ['key', ...REPO_X.map((_, i) => `repo-${i}`)],
    },
    { id: 'key', kind: 'key', x: 44, y: 136, size: 40, role: 'secret' },
    ...REPO_X.map((x, i) => ({
      id: `repo-${i}`,
      kind: 'machine' as const,
      x,
      y: 124,
      w: 64,
      h: 64,
      role: 'live' as const,
    })),
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'secret', mark: 'key', text: 'The key, kept in your config' },
    { role: 'live', text: 'Your repositories, on your machines' },
    { role: 'neutral', empty: 'no-access', text: 'Rediacc: nothing that opens them' },
  ],
  timeline: [],
  description:
    "On the customer's side, one key beside their machines and repositories; above, Rediacc's side has a no-access slot: it stores no readable key to them.",
};
