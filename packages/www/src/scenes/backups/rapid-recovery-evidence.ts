/**
 * rapid-recovery, row `evidenceKept`: the restore is a separate new copy, so nothing is rebuilt over the attacked
 * repository; declaring an incident (paid plans) keeps a held copy of the attacked repository for the investigation.
 * Rows review r3: the held copy was not drawn apart from the store; now it is its own card, carrying the attacked
 * data, under the attacked repository. This row keeps the "attacked box beside a new copy" composition the review
 * found three times (immutable r3 and instant r3 are redrawn).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'rapid-recovery-evidence',
  w: 400,
  h: 225,
  nodes: [
    // The restore: from the store to a separate new copy.
    { id: 'store', kind: 'store', x: 16, y: 24, w: 128, h: 56, role: 'neutral', lock: 'closed' },
    { id: 'restored', kind: 'card', x: 16, y: 144, w: 128, h: 56, role: 'copy' },
    // The attacked repository, left as it was, and the held copy of it.
    {
      id: 'attacked',
      kind: 'card',
      x: 232,
      y: 24,
      w: 152,
      h: 56,
      role: 'danger',
      children: ['attacked-data'],
    },
    { id: 'attacked-data', kind: 'row', x: 252, y: 40, count: 3, role: 'danger' },
    {
      id: 'held',
      kind: 'card',
      x: 232,
      y: 144,
      w: 152,
      h: 56,
      role: 'copy',
      children: ['held-data'],
    },
    { id: 'held-data', kind: 'row', x: 252, y: 160, count: 3, role: 'danger' },
  ],
  edges: [
    { id: 'restore', from: 'store', to: 'restored', role: 'flow' },
    { id: 'hold', from: 'attacked', to: 'held', role: 'copy' },
  ],
  labels: [],
  legend: [
    { role: 'danger', text: 'The attacked repository, never rebuilt over' },
    { role: 'copy', text: 'A held copy of it, for the investigation' },
    { role: 'flow', text: 'The restore lands as a separate copy' },
  ],
  timeline: [],
  description:
    'On the left the store restores a separate new copy; on the right the attacked repository stays as it was, and a held copy of it, carrying the attacked data, is kept below it for the investigation.',
};
