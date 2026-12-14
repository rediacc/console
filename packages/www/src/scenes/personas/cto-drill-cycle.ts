/**
 * for-ctos, row `drill`: a drill is a backup restored as a copy on a spare machine and checked for health, while
 * production serves; drawn as drills along a time line under production's unbroken bar, each drill copy with its
 * passed health check. Source: the failover-testing flow (restore onto a standby as a separate copy, health checks,
 * delete when done; agent/plans/PLAN-backup-program.md live records).
 * Rows review r4: for-ctos r1 repeated failover-testing r1/r3 (production machine beside the standby, the deleted
 * drill copy), and "production is not shown serving". The CTO angle: a drill you can run again and again, production
 * serving the whole time. failover-testing keeps the standby machine and the cleanup.
 * Level 2: the time line is a neutral axis; checks are 20 units; no struck line.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const DRILLS = [48, 168, 288];

export const scene: Scene = {
  id: 'cto-drill-cycle',
  w: 400,
  h: 225,
  nodes: [
    // Production, serving the whole time.
    { id: 'production', kind: 'bar', x: 16, y: 32, w: 368, h: 20, role: 'live' },
    // The drills: each a backup restored as a copy, checked for health.
    ...DRILLS.flatMap((x, i) => [
      {
        id: `drill-${i}`,
        kind: 'card' as const,
        x,
        y: 84,
        w: 64,
        h: 56,
        role: 'copy' as const,
        children: [`healthy-${i}`],
      },
      {
        id: `healthy-${i}`,
        kind: 'check' as const,
        x: x + 20,
        y: 100,
        size: 24,
        role: 'pass' as const,
      },
    ]),
    // Time, one tick per drill.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 168,
      w: 368,
      ticks: DRILLS.map((x) => x + 32),
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'live', text: 'Production serves the whole time' },
    { role: 'copy', text: 'Each drill: the backup restored as a copy' },
    { role: 'pass', text: 'Each drill copy passes its health check' },
  ],
  timeline: [],
  description:
    "Production's bar runs unbroken across the top; below it, along a time line, three drills, each a restored copy with a passed health check.",
};
