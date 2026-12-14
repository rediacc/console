/**
 * for-devops, row `copyServes`: the first second of a fork, zoomed in. The data copies in 64 ms and the copy's disk
 * mounts in 168 ms, both well inside the first second; everything after that is the app's own boot, which runs on past
 * the second. Source: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms,
 * mount 168 ms). Scale: 0 s at x 32, 1 s at x 352 (320 units a second): 64 ms is 20 units, 168 ms 52 units.
 * Rows review r4: for-devops r2 repeated environment-cloning r1 (the same run on the same 12 s time line). This row is
 * the DevOps angle on that run: the copy's own part fits inside the first second, so the wait is your app's boot.
 * environment-cloning keeps the 12 s line. Level 2: the three figures are drawn (two bars and the one-second axis).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'devops-fork-steps',
  w: 400,
  h: 225,
  nodes: [
    // The copy: the data (64 ms), then its disk mounted (168 ms).
    { id: 'data-copied', kind: 'bar', x: 32, y: 40, w: 20, h: 20, role: 'copy' },
    { id: 'disk-mounted', kind: 'bar', x: 52, y: 80, w: 52, h: 20, role: 'copy' },
    { id: 'copy-ready', kind: 'check', x: 112, y: 80, size: 20, role: 'pass' },
    // Then the app boots, on past the first second.
    { id: 'app-boot', kind: 'bar', x: 104, y: 120, w: 280, h: 20, role: 'flow' },
    // The first second: 0 s and 1 s.
    {
      id: 'first-second',
      kind: 'axis',
      x: 32,
      y: 164,
      w: 320,
      ticks: [32, 352],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'copy', text: 'Data in 64 ms, disk in 168 ms' },
    { role: 'pass', text: 'Copy ready inside the first second' },
    { role: 'flow', text: 'After that: your app booting' },
  ],
  timeline: [],
  description:
    'The first second of a fork, from 0 to 1 second: a very short bar for the data copy, a short bar for the disk mount and a check, then a long bar for the app booting that runs on past the second.',
  figures: [
    { text: '64 ms', drawn: 'data-copied' },
    { text: '168 ms', drawn: 'disk-mounted' },
    { text: 'under a second', drawn: 'first-second' },
  ],
};
