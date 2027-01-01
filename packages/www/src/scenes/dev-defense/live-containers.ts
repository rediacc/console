/**
 * production-parity, row `running`: the copy starts from what production really runs, not from a declared setup.
 * Rows review r3: live production is drawn teal and solid (it was a grey dashed frame). Rows review r4 (level 2): the
 * copy is the kit's creates-copy (dashed). Rows review r5 ("generic"): the picture now proves this row's own claim
 * by a count: the declared setup lists two containers, production runs three, and the copy starts with the three
 * production runs, not the two the file declares.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'live-containers',
  w: 400,
  h: 225,
  nodes: [
    // The declared setup (a compose file): two containers. Nothing is built from it.
    {
      id: 'declared',
      kind: 'card',
      x: 16,
      y: 24,
      w: 144,
      h: 60,
      role: 'neutral',
      children: ['declared-row'],
    },
    { id: 'declared-row', kind: 'row', x: 36, y: 44, count: 2, role: 'neutral' },
    // What production runs now: three containers.
    {
      id: 'production',
      kind: 'card',
      x: 16,
      y: 136,
      w: 144,
      h: 60,
      role: 'live',
      children: ['running'],
    },
    { id: 'running', kind: 'row', x: 36, y: 156, count: 3, role: 'live' },
    // The copy starts from the running three.
    { id: 'copy', kind: 'card', x: 240, y: 136, w: 144, h: 60, role: 'copy', children: ['same'] },
    { id: 'same', kind: 'row', x: 260, y: 156, count: 3, role: 'copy' },
  ],
  edges: [{ id: 'fork', from: 'production', to: 'copy', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'neutral', text: 'The declared setup: not what the copy uses' },
    { role: 'live', text: 'Containers production really runs now' },
    { role: 'copy', line: 'dashed', mark: 'arrow', text: 'The copy starts from those same ones' },
  ],
  timeline: [],
  description:
    'A declared setup with two containers sits apart; production runs three containers, and its copy starts with the same three, not the two the setup declares.',
};
