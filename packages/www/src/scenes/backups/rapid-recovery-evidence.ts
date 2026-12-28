/**
 * rapid-recovery, row `evidenceKept`: nothing is rebuilt over the attacked repository; declaring an incident (paid
 * plans) keeps a copy of the attacked repository for the investigation.
 * Rows review r3: the held copy was not drawn apart from the store; now it is its own card, carrying the attacked
 * data, under the attacked repository.
 * Rows review r4: "the attacked copy stays (two red/purple pairs)" lost the reader, and "restore is a new copy beside
 * the old" is instant-recovery's claim alone. The restore is gone from this row: the attacked repository, left as it
 * was, and the held copy being made of it (dashed).
 * The incident's records are not drawn: on hosted accounts they are not available yet (docs forensics.md).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'rapid-recovery-evidence',
  w: 400,
  h: 225,
  nodes: [
    // The attacked repository, left as it was.
    {
      id: 'attacked',
      kind: 'card',
      x: 124,
      y: 24,
      w: 152,
      h: 64,
      role: 'danger',
      children: ['attacked-data'],
    },
    { id: 'attacked-data', kind: 'row', x: 160, y: 44, count: 3, role: 'danger' },
    // The held copy of it, for the investigation.
    {
      id: 'held',
      kind: 'card',
      x: 124,
      y: 136,
      w: 152,
      h: 64,
      role: 'copy',
      children: ['held-data'],
    },
    { id: 'held-data', kind: 'row', x: 160, y: 156, count: 3, role: 'danger' },
  ],
  edges: [{ id: 'hold', from: 'attacked', to: 'held', means: 'creates-copy' }],
  labels: [],
  legend: [
    { role: 'danger', text: 'The attacked repository, never rebuilt over' },
    { role: 'copy', text: 'A held copy of it, for the investigation' },
  ],
  timeline: [],
  description:
    'The attacked repository stays as it was; a held copy of it, carrying the attacked data, is made below it for the investigation.',
};
