/**
 * /ai page row `guards`: guards hold when the model is wrong: only targets the user named, a shell allow-list, and
 * disguised commands refused. Of four requests, three stop at a guard and one clears all three and reaches the
 * server. Source: BRIEF facts sheet, AI shipped (agent/plans/PLAN-sma-security-first.md). Moved faithfully from
 * build-diagrams.mjs (operator: "All is wonderful"); colour-role fixes only (a refused request ends on the kit's null
 * outcome; the server is teal, live).
 * Level 2: the guards are neutral (blue is data moving, not a component); each refused request is `denied`, stopping
 * before its guard with a stop mark (no EmptySlot); the cleared one is a plain link with a check at the server.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const GATES = [136, 200, 264] as const;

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
      role: 'neutral' as const,
    })),
    // The server the cleared request reaches.
    { id: 'server', kind: 'machine', x: 304, y: 80, w: 80, h: 64, role: 'live' },
    { id: 'cleared-check', kind: 'check', x: 332, y: 156, size: 24, role: 'pass' },
  ],
  edges: [
    {
      id: 'request-0',
      from: 'model',
      to: 'guard-0',
      means: 'denied',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 40 },
        { x: 120, y: 40 },
      ],
    },
    {
      id: 'request-1',
      from: 'model',
      to: 'guard-1',
      means: 'denied',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 172 },
        { x: 184, y: 172 },
      ],
    },
    {
      id: 'request-2',
      from: 'model',
      to: 'guard-2',
      means: 'denied',
      points: [
        { x: 80, y: 112 },
        { x: 96, y: 112 },
        { x: 96, y: 64 },
        { x: 248, y: 64 },
      ],
    },
    { id: 'cleared', from: 'model', to: 'server', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Three guards in a row' },
    { role: 'danger', mark: 'stop', text: 'Refused at a guard' },
    { role: 'pass', mark: 'tick', text: 'Cleared every guard' },
  ],
  timeline: [],
  description:
    'A model sends four requests; three are refused before a guard, and only the one that clears all three guards reaches the server.',
};
