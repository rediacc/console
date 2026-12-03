import { PLAN_PRICING } from '@rediacc/shared/subscription';
import { describe, expect, it } from 'vitest';
import { rediaccAnnualLicenseUsd } from '../solution-pages/roi-compute';

describe('ROI calculator licence price', () => {
  it('reads the per-licence annual price from PLAN_PRICING, one licence per server', () => {
    expect(rediaccAnnualLicenseUsd(1)).toBe(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100);
    expect(rediaccAnnualLicenseUsd(5)).toBe((5 * PLAN_PRICING.PROFESSIONAL.annualPriceCents) / 100);
  });

  it('moves up an edition where the licence range ends', () => {
    expect(rediaccAnnualLicenseUsd(6)).toBe((6 * PLAN_PRICING.BUSINESS.annualPriceCents) / 100);
    expect(rediaccAnnualLicenseUsd(39)).toBe((39 * PLAN_PRICING.BUSINESS.annualPriceCents) / 100);
    expect(rediaccAnnualLicenseUsd(40)).toBe((40 * PLAN_PRICING.ENTERPRISE.annualPriceCents) / 100);
  });

  it('no longer carries the retired $100 per server per month figure', () => {
    expect(rediaccAnnualLicenseUsd(10)).not.toBe(10 * 100 * 12);
  });
});
