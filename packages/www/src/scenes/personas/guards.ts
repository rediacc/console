/**
 * /ai page row `guards`: guards hold when the model is wrong: only targets the user named, a shell allow-list, and
 * disguised commands refused. Of four requests, three stop at a guard and one clears all three and reaches the
 * server. Source: BRIEF facts sheet, AI shipped (agent/plans/PLAN-sma-security-first.md). Moved faithfully from
 * build-diagrams.mjs (operator: "All is wonderful"); colour-role fixes only (a refused request ends on the kit's null
 * outcome; the server is teal, live).
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const GATES = [136, 200, 264];

export const scene: Scene = {
  id: 'guards',
  w: 400,
  h: 225,
  nodes: [
    // The model.
    { id: 'model', kind: 'card', x: 16, y: 88, w: 64, h: 48, role: 'neutral' },
    // Three guards in a row.
    ...GATES.map((x, i) => ({
      id: `guard-${i}`,
      kind: 'card' as const,
      x,
      y: 24,
      w: 16,
      h: 176,
      role: 'flow' as const,
    })),
    // Each refused request stops before its guard.
    { id: 'refused-0', kind: 'empty', x: 108, y: 32, role: 'neutral', outcome: 'none' },
    { id: 'refused-1', kind: 'empty', x: 172, y: 160, role: 'neutral', outcome: 'none' },
    { id: 'refused-2', kind: 'empty', x: 236, y: 56, role: 'neutral', outcome: 'none' },
    // The server the cleared request reaches.
    { id: 'server', kind: 'machine', x: 304, y: 80, w: 80, h: 64, role: 'live' },
  ],
  edges: [
    {
      id: 'request-0',
      from: 'model',
      to: 'refused-0',
      role: 'danger',
      outcome: 'none',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 42 },
        { x: 104, y: 42 },
      ],
    },
    {
      id: 'request-1',
      from: 'model',
      to: 'refused-1',
      role: 'danger',
      outcome: 'none',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 170 },
        { x: 168, y: 170 },
      ],
    },
    {
      id: 'request-2',
      from: 'model',
      to: 'refused-2',
      role: 'danger',
      outcome: 'none',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 66 },
        { x: 232, y: 66 },
      ],
    },
    { id: 'cleared', from: 'model', to: 'server', role: 'pass' },
  ],
  labels: [],
  legend: [
    { role: 'flow', text: 'Three guards in a row' },
    { role: 'danger', text: 'Refused at a guard' },
    { role: 'pass', text: 'Cleared every guard' },
  ],
  timeline: [],
  description:
    'A model sends four requests; three stop at a guard and end on nothing, and only the one that clears all three guards reaches the server.',
};
