/**
 * for-ctos, row `drill`: a drill is a backup restored as a copy on a spare machine and checked for health, while
 * production serves; drawn as drills along a time line under production's unbroken bar, each drill copy with its
 * passed health check. Source: the failover-testing flow (restore onto a standby as a separate copy, health checks,
 * delete when done; agent/plans/PLAN-backup-program.md live records).
 * Rows review r4: for-ctos r1 repeated failover-testing r1/r3 (production machine beside the standby, the deleted
 * drill copy), and "production is not shown serving". The CTO angle: a drill that can be run again and again, production
 * serving the whole time. failover-testing keeps the standby machine and the cleanup.
 * Rows review r5 (for-ctos r1): "three ticks and a long bar" did not say what either was. Production is now a machine
 * whose serving bar runs on to the right edge, the backup is drawn, and each drill's restore comes out of it: three
 * drills along production's bar, each a restored copy with its passed health check. No axis.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const DRILLS = [136, 224, 312] as const;

export const scene: Scene = {
  id: 'cto-drill-cycle',
  w: 400,
  h: 225,
  nodes: [
    // Production, serving the whole time.
    { id: 'production', kind: 'machine', x: 16, y: 16, w: 96, h: 64, role: 'live' },
    { id: 'serving', kind: 'bar', x: 120, y: 36, w: 264, h: 24, role: 'live' },
    // The backup every drill restores.
    { id: 'backup', kind: 'store', x: 16, y: 128, w: 96, h: 64, role: 'neutral' },
    // The drills: each the backup restored as a copy, checked for health.
    ...DRILLS.flatMap((x, i): NodeSpec[] => [
      {
        id: `drill-${i}`,
        kind: 'card',
        x,
        y: 92,
        w: 64,
        h: 56,
        role: 'copy',
        children: [`healthy-${i}`],
      },
      { id: `healthy-${i}`, kind: 'check', x: x + 20, y: 108, size: 24, role: 'pass' },
    ]),
  ],
  edges: DRILLS.map((x, i) => ({
    id: `restore-${i}`,
    from: 'backup',
    to: `drill-${i}`,
    means: 'restores' as const,
    points: [
      { x: 112, y: 176 },
      { x: x + 32, y: 176 },
      { x: x + 32, y: 152 },
    ],
  })),
  labels: [],
  legend: [
    { role: 'live', text: 'Production serves the whole time' },
    { role: 'copy', text: 'Each drill restores the backup as a copy' },
    { role: 'pass', mark: 'tick', text: 'Each drill copy passes its health check' },
  ],
  timeline: [],
  description:
    "Production's machine with its serving bar running on to the right; below it, the backup is restored three times, each a drill copy with a passed health check, while production serves.",
};
