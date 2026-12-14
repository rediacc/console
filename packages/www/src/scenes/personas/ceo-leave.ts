/**
 * for-ceos, row `freeToLeave`: if the company stops paying Rediacc, its apps keep running. Cancel a paid plan and its
 * features stay until the end of the billing period, then the account falls back to the free Community plan;
 * repositories keep running the whole time. Source: the pricing FAQ (pages.pricing, cancellation answer) and the
 * subscription terms (paid features remain until the end of the current billing period).
 * Rows review r4: for-ceos r3 repeated vendor-lock-in r1 (two clouds, the copy bars and the pause). The CEO angle on
 * freedom to leave is leaving Rediacc itself: the plan ends, the apps do not. vendor-lock-in keeps the provider move.
 * Level 2: bars are 20 thick; the axis is neutral with 20-unit ticks.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

export const scene: Scene = {
  id: 'ceo-leave',
  w: 400,
  h: 225,
  nodes: [
    // The paid plan: until the cancel, then to the end of the billing period.
    { id: 'paid', kind: 'bar', x: 16, y: 40, w: 216, h: 20, role: 'neutral' },
    // The apps: running the whole time, before and after.
    { id: 'apps', kind: 'bar', x: 16, y: 96, w: 336, h: 20, role: 'live' },
    { id: 'still-serving', kind: 'check', x: 360, y: 96, size: 20, role: 'pass' },
    // Time: the cancel, and the end of the billing period.
    {
      id: 'time',
      kind: 'axis',
      x: 16,
      y: 176,
      w: 368,
      ticks: [136, 232],
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Paid features stay until the period ends' },
    { role: 'live', text: 'Your apps keep running the whole time' },
    { role: 'pass', text: 'Still serving after you leave' },
  ],
  timeline: [],
  description:
    'On a time line with a cancel and the end of the billing period, the paid plan bar stops at the period end, while the bar of running apps carries on unbroken to the end and ends with a check.',
};
