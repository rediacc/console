/**
 * audit-trail, row `chain` (the page's mechanism picture): each log line carries the hash of the line before it, so
 * an edited line breaks the link after it; one command walks the chain and stops at the first line that does not match.
 * Rows review r4: the links were green (green is only "passed") and hairline thin on a phone; the walk was a blue
 * axis. Level 2: the links are plain `links` (neutral), the walk is a running step (a blue bar) under the chain that
 * stops at the break, and both crosses are 20 units.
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
    { id: 'break', kind: 'cross', x: 312, y: 64, size: 20, role: 'danger' },
    // The verify walk along the chain, stopping at the break.
    { id: 'verify', kind: 'bar', x: 16, y: 140, w: 288, h: 20, role: 'flow' },
    { id: 'stop', kind: 'cross', x: 312, y: 140, size: 20, role: 'danger' },
  ],
  edges: [0, 1, 2].map((i) => ({
    id: `link-${i}`,
    from: `line-${i}`,
    to: `line-${i + 1}`,
    means: 'links' as const,
    head: false,
  })),
  labels: [],
  legend: [
    { role: 'neutral', text: "Each line holds the previous line's hash" },
    { role: 'flow', text: 'One command walks the whole chain' },
    { role: 'danger', text: 'An edited line breaks it; verify names it' },
  ],
  timeline: [],
  description:
    "Five audit log lines joined by links, each carrying the previous line's hash; the fourth line was edited and the link after it is broken; the verify walk below runs along the chain and stops at the break.",
};
