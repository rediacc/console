/**
 * financial-services, row `twoFactor`: an organisation-wide rule requires two-factor sign-in; a member with it signs
 * in, a member without it gets a grace period, and a member still without it when the grace ends is suspended.
 * Source: packages/www/src/content/docs/en/organization-security.md (Require two-factor; Grace and suspension),
 * private/account/src/middleware/require-org-2fa.ts (orgTwoFactorState: compliant, grace, suspended).
 * The grace length (1 to 30 days, 14 by default) is not drawn: the row copy does not name it.
 */
import type { Scene } from '@rediacc/account-ui/visual-kit/core';

const MEMBERS = [56, 176, 296];
const MARKS = ['check', 'clock', 'cross'] as const;
const ROLES = ['pass', 'warn', 'danger'] as const;

export const scene: Scene = {
  id: 'bank-two-factor',
  w: 400,
  h: 225,
  nodes: [
    ...MEMBERS.map((x, i) => ({
      id: `member-${i}`,
      kind: 'phone' as const,
      x,
      y: 24,
      role: 'neutral' as const,
    })),
    ...MEMBERS.map((x, i) => ({
      id: `state-${i}`,
      kind: MARKS[i] as (typeof MARKS)[number],
      x: x + 8,
      y: 144,
      size: 32,
      role: ROLES[i] as (typeof ROLES)[number],
    })),
  ],
  edges: MEMBERS.map((_, i) => ({
    id: `state-of-${i}`,
    from: `member-${i}`,
    to: `state-${i}`,
    means: 'links' as const,
  })),
  labels: [],
  legend: [
    { role: 'pass', mark: 'tick', text: 'With a second factor: signs in' },
    { role: 'warn', text: 'Without one: a grace period to add it' },
    { role: 'danger', mark: 'cross', text: 'Still without one: suspended' },
  ],
  timeline: [],
  description:
    'Three members of one organisation: the first has a second factor and signs in, the second has none and waits in a grace period, the third still has none and is suspended.',
};
