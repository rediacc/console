/**
 * financial-services, row `testOnCopy`: a resilience test runs on a full copy of production (a fork, on the same
 * machine) while production keeps serving, so a failing test never reaches the live payments app. Source:
 * packages/www/src/content/docs/en/legal-nis2-dora.md, "Testing against a fork" (fork, run the tests on the fork,
 * delete it; the fork holds production data). No timing drawn: the fork's 12 s lives on environment-cloning.
 * Angle against environment-cloning and for-devops (fork timing, many copies): here the same data is drawn in both,
 * production's serving bar runs on, and the checks belong to the copy.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const CHECKS = [184, 240, 296];

export const scene: Scene = {
  id: 'bank-test-on-copy',
  w: 400,
  h: 225,
  nodes: [
    // Production, with its data, serving the whole time.
    {
      id: 'production',
      kind: 'card',
      x: 16,
      y: 24,
      w: 128,
      h: 56,
      role: 'live',
      children: ['production-data'],
    },
    { id: 'production-data', kind: 'row', x: 40, y: 44, count: 3, role: 'live' },
    { id: 'serving', kind: 'bar', x: 160, y: 44, w: 224, h: 20, role: 'live' },
    // The full copy, the same data, and the test's checks run on it.
    {
      id: 'copy',
      kind: 'card',
      x: 16,
      y: 144,
      w: 128,
      h: 56,
      role: 'copy',
      children: ['copy-data'],
    },
    { id: 'copy-data', kind: 'row', x: 40, y: 160, count: 3, role: 'copy' },
    ...CHECKS.map((x, i) => ({
      id: `check-${i}`,
      kind: 'check' as const,
      x,
      y: 160,
      size: 24,
      role: 'pass' as const,
    })),
  ],
  edges: [
    { id: 'fork', from: 'production', to: 'copy', means: 'creates-copy' },
    { id: 'test', from: 'copy', to: 'check-0', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Production keeps serving through the test' },
    { role: 'copy', text: 'A full copy of production takes the test' },
    { role: 'pass', mark: 'tick', text: "The copy passes the test's checks" },
  ],
  timeline: [],
  description:
    'Production, with its data, keeps a serving bar running to the right; below it a full copy with the same data, made from production, passes three checks of the test.',
};
