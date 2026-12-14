/**
 * safe-os-testing, row `wholeApp`: one command copies the whole running app, its containers, its database and its
 * settings, as one unit. Rows review r4: the layers were unlabelled (the legend now names them top down) and the
 * copy arrow is the kit's creates-copy (dashed).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'whole-app-copy',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'live',
      kind: 'region',
      x: 16,
      y: 40,
      w: 160,
      h: 144,
      role: 'live',
      children: ['live-app', 'live-db', 'live-settings'],
    },
    { id: 'live-app', kind: 'card', x: 32, y: 56, w: 128, h: 32, role: 'live' },
    { id: 'live-db', kind: 'store', x: 32, y: 100, w: 128, h: 40, role: 'live' },
    { id: 'live-settings', kind: 'row', x: 32, y: 152, count: 4, role: 'live' },
    {
      id: 'copy',
      kind: 'region',
      x: 224,
      y: 40,
      w: 160,
      h: 144,
      role: 'copy',
      children: ['copy-app', 'copy-db', 'copy-settings'],
    },
    { id: 'copy-app', kind: 'card', x: 240, y: 56, w: 128, h: 32, role: 'copy' },
    { id: 'copy-db', kind: 'store', x: 240, y: 100, w: 128, h: 40, role: 'copy' },
    { id: 'copy-settings', kind: 'row', x: 240, y: 152, count: 4, role: 'copy' },
  ],
  edges: [{ id: 'one-command', from: 'live', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'live', text: 'Live app: containers, database, settings, top down' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'One command copies all three together' },
  ],
  timeline: [],
  description:
    'The live app as one unit of containers, a database and settings, and beside it a copy of the whole unit.',
};
