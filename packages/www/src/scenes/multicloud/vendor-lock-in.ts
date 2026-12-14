/**
 * vendor-lock-in, row `move` (the page's mechanism picture; the home of the provider move, rows review r3 repeats):
 * one command copies the repository from provider A to provider B while the app serves; the app stops once, for
 * 20.5 s, for the last changes, then serves on B. Source: packages/www/public/assets/tutorials/
 * tutorial-live-migration.cast (2 GB repo, 20.5 s downtime). The row copy names 20.5 s.
 * Rows review r4 (vendor-lock-in r1): the clouds were unlabelled and the marks small on a phone. Now each provider
 * sits over its own serving bar (A over the first, B over the last), the legend names them, the bars are 20 thick,
 * and the stop is a waiting bar whose length is the 20.5 s.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'vendor-lock-in',
  w: 400,
  h: 225,
  nodes: [
    { id: 'provider-a', kind: 'cloud', x: 16, y: 24, w: 112, h: 64, role: 'neutral' },
    { id: 'provider-b', kind: 'cloud', x: 272, y: 24, w: 112, h: 64, role: 'neutral' },
    // The app serving: on A, one short stop, then on B.
    { id: 'serving-a', kind: 'bar', x: 16, y: 124, w: 220, h: 20, role: 'live' },
    { id: 'stop', kind: 'bar', x: 240, y: 124, w: 28, h: 20, role: 'warn' },
    { id: 'serving-b', kind: 'bar', x: 272, y: 124, w: 112, h: 20, role: 'live' },
    // The bulk copy runs under the serving line, before the stop.
    { id: 'copying', kind: 'bar', x: 16, y: 164, w: 220, h: 20, role: 'flow' },
  ],
  edges: [{ id: 'move', from: 'provider-a', to: 'provider-b', means: 'moves-data' }],
  labels: [],
  legend: [
    { role: 'flow', text: 'One command; the copy runs while serving' },
    { role: 'live', text: 'Serving on provider A, then provider B' },
    { role: 'warn', text: 'One stop of 20.5 s' },
  ],
  timeline: [],
  description:
    'One command copies the repository from provider A to provider B while the app serves; the serving line has one short stop, 20.5 s, before it continues on B.',
  figures: [{ text: '20.5 s', drawn: 'stop' }],
};
