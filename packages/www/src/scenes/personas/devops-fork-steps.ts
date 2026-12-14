/**
 * for-devops, row `copyServes`: the first second of a fork, zoomed in. The data copies in 64 ms and the copy's disk
 * mounts in 168 ms, both well inside the first second; everything after that is the app's own boot, which runs on past
 * the second. Source: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms,
 * mount 168 ms). Scale: 0 s at x 32, 1 s at x 352 (320 units a second, a tick every 100 ms = 32 units): 64 ms is 20
 * units, 168 ms 52 units.
 * Rows review r4: for-devops r2 repeated environment-cloning r1 (the same run on the same 12 s time line). This row is
 * the DevOps angle on that run: the copy's own part fits inside the first second, so the wait is your app's boot.
 * Rows review r5: the copy steps were purple (purple is a copy, not motion): they are running steps, so blue; the
 * app's boot is the neutral rest of the start; the axis has a scale, a tick every 100 ms from 0 to 1 s.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const TICKS = Array.from({ length: 11 }, (_, i) => 32 + i * 32);

export const scene: Scene = {
  id: 'devops-fork-steps',
  w: 400,
  h: 225,
  nodes: [
    // The copy: the data (64 ms), then its disk mounted (168 ms).
    { id: 'data-copied', kind: 'bar', x: 32, y: 32, w: 20, h: 24, role: 'flow' },
    { id: 'disk-mounted', kind: 'bar', x: 52, y: 72, w: 52, h: 24, role: 'flow' },
    // Then the app boots, on past the first second.
    { id: 'app-boot', kind: 'bar', x: 104, y: 112, w: 280, h: 24, role: 'neutral' },
    // The first second, a tick every 100 ms.
    {
      id: 'first-second',
      kind: 'axis',
      x: 32,
      y: 160,
      w: 320,
      ticks: TICKS,
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'flow', text: 'Data in 64 ms, disk in 168 ms' },
    { role: 'neutral', text: 'Then your app boots, past the second' },
    { role: 'neutral', text: 'Scale: the first second, in tenths' },
  ],
  timeline: [],
  description:
    'The first second of a fork on a scale with a tick every 100 ms: a very short blue bar for the data copy, a short blue bar for the disk mount, then a long grey bar for the app booting that runs on past the second.',
  figures: [
    { text: '64 ms', drawn: 'data-copied' },
    { text: '168 ms', drawn: 'disk-mounted' },
    { text: 'under a second', drawn: 'first-second' },
  ],
};
