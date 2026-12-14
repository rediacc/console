/**
 * audit-trail, row `events`: every config change, refusal and secret reveal made with the command-line tool is
 * written to one log, on by default, and the log can be read narrowed (by time, path, or human versus agent).
 * Rows review r3: the filter chips meant nothing and teal stood for something that is not live.
 * Rows review r5: "default-on and the filters are absent". The tool writes every event into the log with nothing
 * switched on first (the legend says on by default), and the log is read through a filter into a narrower view: here
 * only its two refusals.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const entry = (
  id: string,
  x: number,
  y: number,
  w: number,
  role: 'neutral' | 'danger' | 'secret'
): NodeSpec[] => [
  { id, kind: 'block', x, y, role, strong: role !== 'neutral' },
  {
    id: `${id}-text`,
    kind: 'line',
    x: x + 32,
    y: y + 8,
    to: [{ x: x + 32 + w, y: y + 8 }],
    role: 'neutral',
  },
];

// The whole log: config changes, refusals and a secret reveal.
const KINDS = ['neutral', 'danger', 'neutral', 'secret', 'danger'] as const;
const logEntries = KINDS.flatMap((role, i) => entry(`entry-${i}`, 148, 40 + i * 32, 64, role));
// The narrowed view: only the refusals.
const viewEntries = [0, 1].flatMap((i) => entry(`refusal-${i}`, 304, 84 + i * 36, 32, 'danger'));

export const scene: Scene = {
  id: 'audit-events',
  w: 400,
  h: 225,
  nodes: [
    // The command-line tool.
    { id: 'cli', kind: 'window', x: 16, y: 80, w: 88, h: 64, role: 'neutral' },
    // One log, on by default.
    {
      id: 'log',
      kind: 'card',
      x: 136,
      y: 24,
      w: 128,
      h: 176,
      role: 'neutral',
      children: logEntries.map((n) => n.id),
    },
    ...logEntries,
    // Read narrowed: a filtered view.
    {
      id: 'view',
      kind: 'card',
      x: 292,
      y: 68,
      w: 92,
      h: 88,
      role: 'neutral',
      children: viewEntries.map((n) => n.id),
    },
    ...viewEntries,
  ],
  edges: [
    { id: 'writes', from: 'cli', to: 'log', means: 'moves-data' },
    { id: 'narrowed', from: 'log', to: 'view', means: 'links' },
  ],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Every event logged, on by default' },
    { role: 'danger', text: 'Refusals, and a view filtered to them' },
    { role: 'secret', text: 'A secret reveal' },
  ],
  timeline: [],
  description:
    'The command-line tool writes every event to one log, on by default: config changes, refusals and a secret reveal, each a line of its own kind; read through a filter, a narrower view shows only the refusals.',
};
