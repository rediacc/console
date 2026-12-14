/**
 * for-ceos, row `freeToLeave`: if the company stops paying Rediacc, its apps keep running. Cancel a paid plan and its
 * features stay until the end of the billing period, then the account falls back to the free Community plan;
 * repositories keep running the whole time. Source: the pricing FAQ (pages.pricing, cancellation answer) and the
 * subscription terms (paid features remain until the end of the current billing period).
 * Rows review r4: for-ceos r3 repeated vendor-lock-in r1 (two clouds, the copy bars and the pause). The CEO angle on
 * freedom to leave is leaving Rediacc itself: the plan ends, the apps do not. vendor-lock-in keeps the provider move.
 * Rows review r5 (for-ceos r3): the cancel point was not drawn, and the bars-on-a-line looked like vendor-lock-in.
 * The cancel is now a marker across the plan's line; after it the paid features are "will end" (warn outline) up to
 * the period's end; below, the repositories are running machines in one teal span under the whole line. No axis.
 */
import type { NodeSpec, Scene } from '@rediacc/account-ui/visual-kit/core';

const MACHINES = [40, 152, 264];

export const scene: Scene = {
  id: 'ceo-leave',
  w: 400,
  h: 225,
  nodes: [
    // The paid plan, until the cancel.
    { id: 'paid', kind: 'bar', x: 16, y: 40, w: 120, h: 24, role: 'neutral' },
    // The cancel point.
    { id: 'cancel', kind: 'line', x: 136, y: 20, to: [{ x: 136, y: 84 }], role: 'neutral' },
    // After the cancel: the paid features stay, and end with the billing period.
    { id: 'until-period-end', kind: 'bar', x: 136, y: 40, w: 112, h: 24, role: 'warn' },
    // The repositories: running the whole time, before and after.
    {
      id: 'apps',
      kind: 'card',
      x: 16,
      y: 112,
      w: 368,
      h: 88,
      role: 'live',
      children: MACHINES.map((_, i) => `app-${i}`),
    },
    ...MACHINES.map(
      (x, i): NodeSpec => ({
        id: `app-${i}`,
        kind: 'machine',
        x,
        y: 128,
        w: 96,
        h: 56,
        role: 'live',
      })
    ),
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Paid plan, up to the cancel line' },
    { role: 'warn', text: 'Paid features stay until the period ends' },
    { role: 'live', text: 'Your repositories keep running the whole time' },
  ],
  timeline: [],
  description:
    'A plan line with a cancel marker: the paid plan runs up to it, the paid features stay on in outline until the billing period ends; below, the repositories run on in one span the whole time.',
};
