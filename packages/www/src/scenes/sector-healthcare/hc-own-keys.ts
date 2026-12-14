/**
 * healthcare, row `ownKeys`: each clinical system (a repository) is encrypted at rest with its own key, so the key of
 * one system opens that system only. Drawn as three locked systems, each with its own key below it; one system's key
 * reaching for the next system is refused. Sources: packages/www/src/content/docs/en/rules-of-rediacc-security.md:19
 * ("each repository has its own key"), legal-hipaa.md:24 (LUKS2 on every repository volume); the code check of the
 * per-repository key is in the sector report.
 * Re-angle: backups/repo-keys shows a new key per repository and the fork sharing it; for-ceos/ceo-keys shows who
 * holds the key. This picture is about blast radius between a hospital's systems: one key, one system.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

/** The left edge of each system's column. */
const COLUMNS = [16, 152, 288];

export const scene: Scene = {
  id: 'hc-own-keys',
  w: 400,
  h: 225,
  nodes: COLUMNS.flatMap((x, i): NodeSpec[] => [
    {
      id: `system-${i}`,
      kind: 'store',
      x,
      y: 24,
      w: 96,
      h: 80,
      role: 'live',
      children: [`lock-${i}`],
    },
    { id: `lock-${i}`, kind: 'lock', x: x + 36, y: 56, size: 24, role: 'secret' },
    { id: `key-${i}`, kind: 'key', x: x + 36, y: 164, size: 24, role: 'secret' },
  ]),
  edges: [
    ...COLUMNS.map((_, i) => ({
      id: `opens-${i}`,
      from: `key-${i}`,
      to: `system-${i}`,
      means: 'links' as const,
    })),
    // The first system's key, tried on the second system: refused before it.
    {
      id: 'next-refused',
      from: 'key-0',
      to: 'system-1',
      means: 'denied',
      points: [
        { x: 76, y: 176 },
        { x: 128, y: 176 },
        { x: 128, y: 64 },
        { x: 140, y: 64 },
      ],
    },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Records, lab, imaging: three clinical systems' },
    { role: 'secret', mark: 'lock', text: 'Each one locked with its own key' },
    { role: 'danger', mark: 'stop', text: "One system's key cannot open the next" },
  ],
  timeline: [],
  description:
    "Three locked clinical systems side by side, each opened by its own key below it; the first system's key, tried on the second system, is refused before it.",
};
