/**
 * audit-trail, row `chain` (the page's mechanism picture): each log line carries the hash of the line before it, so
 * an edited line breaks the link after it; one command walks the chain and stops at the first line that does not match.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const EDITED = 3;
const X = (i: number) => 16 + i * 80;
const lines: NodeSpec[] = Array.from({ length: 5 }, (_, i) => ({
  id: `line-${i}`,
  kind: 'card',
  x: X(i),
  y: 48,
  w: 48,
  h: 56,
  role: i === EDITED ? 'danger' : 'neutral',
}));

export const scene: Scene = {
  id: 'audit-trail',
  w: 400,
  h: 225,
  nodes: [
    ...lines,
    // The broken link, after the edited line.
    { id: 'break', kind: 'cross', x: 312, y: 68, size: 16, role: 'danger' },
    // The verify walk: one tick per link it checks, stopping at the break.
    { id: 'verify', kind: 'axis', x: 16, y: 140, w: 288, ticks: [80, 160, 240], role: 'flow' },
    { id: 'stop', kind: 'cross', x: 312, y: 140, size: 16, role: 'danger' },
  ],
  edges: [0, 1, 2].map((i) => ({
    id: `link-${i}`,
    from: `line-${i}`,
    to: `line-${i + 1}`,
    role: 'pass' as const,
    head: false,
  })),
  labels: [],
  legend: [
    { role: 'pass', text: "Each line holds the previous line's hash" },
    { role: 'flow', text: 'One command walks the whole chain' },
    { role: 'danger', text: 'An edited line breaks it; verify names it' },
  ],
  timeline: [],
  description:
    "Five audit log lines joined by links, each carrying the previous line's hash; the fourth line was edited and the link after it is broken; the verify walk below checks the links and stops at the break.",
};
