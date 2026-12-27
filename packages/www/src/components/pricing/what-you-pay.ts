/** The figures of the examples under "What you pay for" (PricingWhatYouPay.astro). A test holds them to the plans. */
import { MACHINE_RULE } from './plan-table';

export const PAY_EXAMPLES = {
  /** On the Free account. */
  solo: { servers: 1, apps: 5, copies: 10, people: 1 },
  team: { servers: 3, apps: 40, people: 8 },
  /** The team's test server: gone before a new machine starts to count, so it adds nothing. */
  testDays: MACHINE_RULE.newDays - 2,
  larger: { servers: 6 },
} as const;
