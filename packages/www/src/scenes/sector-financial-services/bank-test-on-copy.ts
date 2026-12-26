/**
 * financial-services, row `testOnCopy`: a resilience test runs on a working copy of production (a fork, on the same
 * machine) and one of its checks fails, while production keeps serving, so the failure stays on the copy. Sources:
 * packages/www/src/content/docs/en/legal-nis2-dora.md, "Testing against a fork" (fork, run the tests on the fork,
 * delete it; the fork holds production data); docs/en/rules-of-rediacc-networking.md (a fork's connections into
 * its parent's range reach the fork's own services, never the parent's). No timing drawn: the fork's 12 s lives on
 * environment-cloning.
 * Sectors review r1 (fix 13): the copy's checks were all passes, the For CTOs drill row's picture; now one check
 * fails on the copy while production's serving bar runs on, which proves "a failure breaks only the copy".
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

/** The test's checks on the copy: two pass, the last fails. */
const CHECKS = [184, 240] as const;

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
    // The working copy, the same data, and the test's checks run on it: one fails there.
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
    { id: 'check-failed', kind: 'cross', x: 296, y: 160, size: 24, role: 'danger' },
  ],
  edges: [
    { id: 'fork', from: 'production', to: 'copy', means: 'creates-copy' },
    { id: 'test', from: 'copy', to: 'check-0', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'live', text: 'Production keeps serving through the test' },
    { role: 'copy', text: 'The working copy the test runs on' },
    { role: 'danger', mark: 'cross', text: 'A failed check stays on the copy' },
  ],
  timeline: [],
  description:
    "Production, with its data, keeps a serving bar running to the right; below it a working copy with the same data, made from production, passes two of the test's checks and fails the third, while production keeps serving.",
};
