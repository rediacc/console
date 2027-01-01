import { PLAN_PRICING } from '@rediacc/shared/subscription';
import { describe, expect, it } from 'vitest';
import { computeRoi, ROI_DEFAULTS, rediaccAnnualLicenseUsd } from '../solution-pages/roi-compute';

describe('ROI calculator licence price', () => {
  it('reads the per-licence annual price from PLAN_PRICING, one licence per 5 servers', () => {
    expect(rediaccAnnualLicenseUsd(1)).toBe(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100);
    expect(rediaccAnnualLicenseUsd(5)).toBe(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100);
    expect(rediaccAnnualLicenseUsd(25)).toBe(
      (5 * PLAN_PRICING.PROFESSIONAL.annualPriceCents) / 100
    );
  });

  it('moves up an edition where the licence range ends', () => {
    expect(rediaccAnnualLicenseUsd(26)).toBe((6 * PLAN_PRICING.BUSINESS.annualPriceCents) / 100);
    expect(rediaccAnnualLicenseUsd(195)).toBe((39 * PLAN_PRICING.BUSINESS.annualPriceCents) / 100);
  });

  it('no longer carries the retired $100 per server per month figure', () => {
    expect(rediaccAnnualLicenseUsd(10)).not.toBe(10 * 100 * 12);
  });
});

describe('ROI calculator Enterprise fleets', () => {
  it.each([196, 200, 1000])('returns no licence price at %i servers', (servers) => {
    expect(rediaccAnnualLicenseUsd(servers)).toBeNull();
  });

  it.each([196, 1000])('returns no Rediacc cost, savings or payback at %i servers', (servers) => {
    const out = computeRoi({ ...ROI_DEFAULTS.mid, servers });
    expect(out.contactSales).toBe(true);
    expect(out.rediaccAnnualTco).toBeNull();
    expect(out.tcoSavings).toBeNull();
    expect(out.annualSavings).toBeNull();
    expect(out.paybackMonths).toBe(0);
    expect(out.threeYearRoiPct).toBe(0);
  });

  it('still prices a 195 server fleet', () => {
    const out = computeRoi({ ...ROI_DEFAULTS.mid, servers: 195 });
    expect(out.contactSales).toBe(false);
    expect(out.rediaccAnnualTco).toBeGreaterThan(0);
    expect(out.annualSavings).not.toBeNull();
  });
});
