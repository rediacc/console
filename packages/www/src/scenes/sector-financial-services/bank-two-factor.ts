/**
 * financial-services, row `twoFactor`: once an owner or admin requires two-factor sign-in, a member without a second
 * factor gets a grace period, 14 days by default, and is suspended if still without one when it ends; owners are
 * never suspended. Source: packages/www/src/content/docs/en/organization-security.md (Require two-factor; Grace and
 * suspension), private/account/src/middleware/require-org-2fa.ts (orgTwoFactorState: compliant, grace, suspended).
 * The figure "14 days" (the row copy's default grace) is drawn: an axis of 15 ticks, day 0 to day 14, under the
 * grace bar.
 * Sector review r2: "three plain phones; nothing shows the admin rule or the 14 days; the clock's swatch is a
 * hollow square". Now one member on a 14-day scale; the admin rule and the owners' exemption are in the legend, and
 * the waiting is an amber outline bar, which its swatch draws.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const DAY0 = 88;
const DAY = 20;
const TICKS = Array.from({ length: 15 }, (_, i) => DAY0 + i * DAY);

export const scene: Scene = {
  id: 'bank-two-factor',
  w: 400,
  h: 225,
  nodes: [
    // A member without a second factor.
    { id: 'member', kind: 'phone', x: 24, y: 64, role: 'neutral' },
    // The grace period, from the day the rule is turned on to day 14.
    { id: 'grace', kind: 'bar', x: DAY0, y: 108, w: 14 * DAY, h: 20, role: 'warn' },
    // Suspended at the end of the grace period.
    { id: 'suspended', kind: 'cross', x: DAY0 + 14 * DAY - 12, y: 80, size: 20, role: 'danger' },
    // The days, 0 to 14.
    {
      id: 'days',
      kind: 'axis',
      x: DAY0,
      y: 148,
      w: 14 * DAY,
      ticks: TICKS,
      tick: 20,
      role: 'neutral',
    },
  ],
  edges: [],
  labels: [],
  legend: [
    { role: 'neutral', text: 'Member without one, after an admin requires it' },
    { role: 'warn', text: "14 days' grace by default to add one" },
    { role: 'danger', mark: 'cross', text: 'Then suspended; owners never are' },
  ],
  timeline: [],
  description:
    "A member's phone without a second factor beside a scale of 14 days: an amber grace bar runs from the day an admin requires a second factor to day 14, where a red cross marks the suspension.",
  figures: [{ text: '14 days', drawn: 'days' }],
};
