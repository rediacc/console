import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAN_METADATA, PLAN_ORDER, PLAN_PRICING } from '@rediacc/shared/subscription';
import { describe, expect, it } from 'vitest';
import { buildPlans, listedPlans, pricedPlans } from '../pricing-plans';

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('pricing without checkout', () => {
  it('marks no plan self-serve', () => {
    for (const code of PLAN_ORDER) {
      expect(PLAN_METADATA[code].selfServe, code).toBe(false);
    }
  });

  it('prices the five plans of the table, only Enterprise contact-only, the two free plans at zero', () => {
    const plans = buildPlans();
    expect(plans.map((p) => p.id)).toEqual([
      'free',
      'community',
      'professional',
      'business',
      'enterprise',
    ]);
    expect(plans.filter((p) => p.contactOnly).map((p) => p.id)).toEqual(['enterprise']);
    expect(plans.filter((p) => p.free).map((p) => p.id)).toEqual(['free', 'community']);
  });

  it('lists every plan with a list price in the structured data, Enterprise included', () => {
    expect(pricedPlans(buildPlans()).map((p) => p.id)).toEqual(['professional', 'business']);
    const listed = listedPlans(buildPlans());
    expect(listed.map((p) => p.id)).toEqual(['professional', 'business', 'enterprise']);
    expect(listed.at(-1)?.annual).toBe(PLAN_PRICING.ENTERPRISE.annualPriceCents / 100);
    const card = read('../CfPricingCard.astro');
    expect(card).toMatch(/data-monthly-price=\{plan\.contactOnly \? undefined/);
    expect(read('../../pages/[lang]/pricing.astro')).toMatch(/plans: listedPlans\(allPlans\)/);
  });

  it('renders no checkout element in the plan table', () => {
    const table = read('../pricing/PricingPlanTable.astro');
    expect(table).not.toMatch(/data-checkout/);
    expect(table).not.toMatch(/useCheckout/);
    expect(table).not.toMatch(/checkout_start/);
  });

  it('renders no checkout element or handler in the pricing card', () => {
    const card = read('../CfPricingCard.astro');
    expect(card).not.toMatch(/data-checkout/);
    expect(card).not.toMatch(/useCheckout/);
    expect(card).not.toMatch(/checkout_start/);
    expect(card).not.toMatch(/openRegionPicker/);
  });

  it('does not ask the card for a checkout on the pricing page', () => {
    expect(read('../../pages/[lang]/pricing.astro')).not.toMatch(/useCheckout/);
  });

  it('keeps the contact and account-link branches the card falls back to', () => {
    const card = read('../CfPricingCard.astro');
    expect(card).toMatch(/SCHEDULE_CONSULTATION/);
    expect(card).toMatch(/<AccountLink/);
  });
});
