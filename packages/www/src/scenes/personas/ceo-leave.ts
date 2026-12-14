/**
 * for-ceos, row `freeToLeave`: changing provider is a planned copy: the main copy runs while the app serves, then a
 * short stop (a gap) for the last changes, and the app serves at the new provider. Source: tutorial-live-migration.cast
 * (bulk copy while serving, a short final stop; the row names no number, so none is drawn).
 * Rows review r3: the short downtime window is drawn as a gap, apart from vendor-lock-in's provider-to-provider copy;
 * the moved app is a copy (purple), no longer dashed teal.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-leave',
  w: 400,
  h: 225,
  nodes: [
    // The two providers.
    { id: 'old-provider', kind: 'cloud', x: 16, y: 32, w: 96, h: 56, role: 'neutral' },
    { id: 'new-provider', kind: 'cloud', x: 288, y: 32, w: 96, h: 56, role: 'neutral' },
    // The app, serving at the old provider; a short stop; serving at the new one.
    { id: 'serving-old', kind: 'bar', x: 16, y: 112, w: 236, role: 'live' },
    { id: 'short-stop', kind: 'gap', x: 260, y: 112, role: 'warn' },
    { id: 'serving-new', kind: 'bar', x: 292, y: 112, w: 92, role: 'copy' },
    // The main copy, running while the app serves.
    { id: 'main-copy', kind: 'bar', x: 56, y: 148, w: 196, role: 'flow' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'flow', text: 'The main copy runs while the app serves' },
    { role: 'warn', text: 'A short stop for the last changes' },
    { role: 'copy', text: 'Serving at the new provider' },
  ],
  timeline: [],
  description:
    'Under the old provider the app serves on one long bar while the main copy runs beneath it; a short pause follows, and the app serves on under the new provider.',
};
