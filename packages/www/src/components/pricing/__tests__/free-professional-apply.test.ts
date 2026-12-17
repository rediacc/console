/**
 * The free Professional calls to action open the portal application (operator decision
 * 2026-12-17): the subscription page with `apply=free-professional` and the kind as query
 * parameters, never a hash, which the portal's sign-in round trip would drop.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FREE_PROFESSIONAL_ELIGIBILITY_KINDS } from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import {
  FREE_PROFESSIONAL_APPLY_KINDS,
  freeProfessionalApplyHref,
  startupApplyHref,
} from '../free-professional-apply';

const source = (file: string) =>
  readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8');

describe('freeProfessionalApplyHref', () => {
  it('links the subscription page with the application query', () => {
    expect(freeProfessionalApplyHref()).toBe('/account/subscription?apply=free-professional');
  });

  it('carries every eligibility kind as a query parameter', () => {
    for (const kind of FREE_PROFESSIONAL_APPLY_KINDS) {
      const href = freeProfessionalApplyHref(kind);
      expect(href).toBe(`/account/subscription?apply=free-professional&kind=${kind}`);
      expect(href).not.toContain('#');
    }
  });

  it('drops a kind the portal does not know', () => {
    for (const kind of ['unspecified', 'government', '', null, undefined]) {
      expect(freeProfessionalApplyHref(kind)).toBe('/account/subscription?apply=free-professional');
    }
  });

  it('mirrors the shared eligibility kinds', () => {
    expect(new Set(FREE_PROFESSIONAL_APPLY_KINDS)).toEqual(
      new Set(FREE_PROFESSIONAL_ELIGIBILITY_KINDS)
    );
  });
});

describe('startupApplyHref', () => {
  it('links the subscription page with the startup application query, never a hash', () => {
    expect(startupApplyHref()).toBe('/account/subscription?apply=startup');
  });
});

describe('the pricing components link the application', () => {
  it('the plan table column, the pay-less card and the calculator use the deep link', () => {
    expect(source('PricingPlanTable.astro')).toContain('href={freeProfessionalApplyHref()}');
    expect(source('PricingPayLess.astro')).toContain('freeProfessionalApplyHref()');
    expect(source('PricingPayLess.astro')).toContain('startupApplyHref()');
    const calculator = source('PricingCalculator.astro');
    expect(calculator).toContain('data-pc-cta-apply');
    expect(calculator).toMatch(/ctaApply\.href = freeProfessionalApplyHref\(/);
  });

  it('the pay-yearly card switches the plan table to annual and the rules line opens the FAQ answer', () => {
    const payLess = source('PricingPayLess.astro');
    expect(payLess).toContain('data-billing-period="annual"');
    expect(payLess).toContain('href="#faq-programmes"');
    const toggle = readFileSync(
      fileURLToPath(new URL('../../BillingToggle.astro', import.meta.url)),
      'utf8'
    );
    expect(toggle).toContain('[data-billing-period]');
    expect(toggle).toContain("get('billing')");
  });

  it('no component says the answer is confirmed at sign-up', () => {
    expect(source('PricingCalculator.astro')).not.toContain('eligibility.confirmed');
  });
});
