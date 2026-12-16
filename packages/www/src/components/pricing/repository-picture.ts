/**
 * The picture in the "Repositories" hint: one repository is one box that holds an application,
 * its database and its files, sealed as one encrypted disk image, so it is copied, backed up and
 * moved as one. Drawn from the visual kit (private/account/ui/src/visual-kit): kit roles and
 * shapes only, no text in the picture (the caption and the hint carry the words), checked at
 * validate() level 2 by its test. It is not a scene file under src/scenes, because it is a hint
 * picture, not a page row's diagram; the page renders it once, as static SVG, on the server.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

// The files: three blocks in a column, the uploaded files of the application.
const files: NodeSpec[] = [0, 1, 2].map((i) => ({
  id: `file-${i}`,
  kind: 'block',
  x: 288,
  y: 76 + i * 28,
  role: 'live',
}));

export const repositoryPicture: Scene = {
  id: 'pricing-repository',
  w: 400,
  h: 225,
  nodes: [
    {
      id: 'repository',
      kind: 'card',
      x: 16,
      y: 24,
      w: 368,
      h: 176,
      role: 'live',
      children: ['app', 'database', 'seal', ...files.map((n) => n.id)],
    },
    { id: 'app', kind: 'window', x: 40, y: 80, w: 96, h: 64, role: 'live' },
    { id: 'database', kind: 'store', x: 160, y: 84, w: 96, h: 56, role: 'live' },
    ...files,
    { id: 'seal', kind: 'lock', x: 344, y: 36, size: 20, role: 'secret' },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'live', text: 'One repository: app, database and files' },
    { role: 'secret', mark: 'lock', text: 'One encrypted disk image' },
  ],
  timeline: [],
  description: 'An application, its database and its files inside one sealed box.',
  figures: [],
};
