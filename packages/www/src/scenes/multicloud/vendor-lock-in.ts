/**
 * vendor-lock-in, row `move` (the page's mechanism picture; the home of the provider move, rows review r3 repeats):
 * one command copies the repository from provider A to provider B while the app serves; the app stops once, for
 * 20.5 s, for the last changes, then serves on B. Source: packages/www/public/assets/tutorials/
 * tutorial-live-migration.cast (2 GB repo, 20.5 s downtime). The row copy names 20.5 s.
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
    { id: 'serving-a', kind: 'bar', x: 16, y: 124, w: 220, role: 'live' },
    { id: 'stop', kind: 'gap', x: 240, y: 124, w: 32, h: 16, role: 'warn' },
    { id: 'serving-b', kind: 'bar', x: 276, y: 124, w: 108, role: 'live' },
    // The bulk copy runs under the serving line, before the stop.
    { id: 'copying', kind: 'bar', x: 16, y: 160, w: 220, role: 'flow' },
  ],
  edges: [{ id: 'move', from: 'provider-a', to: 'provider-b', role: 'flow' }],
  labels: [],
  legend: [
    { role: 'flow', text: 'One command; the copy runs while serving' },
    { role: 'live', text: 'The app serving, on A, then on B' },
    { role: 'warn', text: 'The gap: a 20.5 s stop' },
  ],
  timeline: [],
  description:
    'One command copies the repository from provider A to provider B while the app serves; the serving line has one short gap, the 20.5 s stop, before it continues on B.',
  figures: ['20.5 s'],
};
