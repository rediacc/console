/**
 * The free Professional calls to action open the portal application (operator decision
 * 2026-12-17): the subscription page with `apply=free-professional` and the kind as query
 * parameters, never a hash, which the portal's sign-in round trip would drop.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FREE_PROFESSIONAL_ELIGIBILITY_KINDS } from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import { anchorId } from '../anchor-links';
import {
  FREE_PROFESSIONAL_APPLY_KINDS,
  freeProfessionalApplyHref,
  startupApplyHref,
} from '../free-professional-apply';
import { sizeItStart } from '../size-it';
import { sizeItModel } from '../size-it-model';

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
  it("the plan table's Professional column, the pay-less card and the calculator use the deep link", () => {
    expect(source('PricingPlanTable.astro')).toContain('href={freeProfessionalApplyHref()}');
    expect(source('PricingPayLess.astro')).toContain('freeProfessionalApplyHref()');
    expect(source('PricingPayLess.astro')).toContain('startupApplyHref()');
    const calculator = source('PricingCalculator.astro');
    expect(calculator).toContain('data-pc-cta-apply');
    expect(calculator).toMatch(/ctaApply\.href = freeProfessionalApplyHref\(/);
  });

  it('the pay-less cards are free Professional and the Startup programme only (R9 drops "Pay yearly"); the rules line opens the FAQ answer', () => {
    const payLess = source('PricingPayLess.astro');
    expect(payLess.match(/^ {4}id: '/gm)).toHaveLength(2);
    expect(payLess).toContain("id: 'free-professional'");
    expect(payLess).toContain("id: 'startup-programme'");
    expect(payLess).not.toContain('pay-yearly');
    expect(payLess).not.toContain('payLess.yearly');
    expect(payLess).not.toContain('data-billing-period');
    expect(payLess).toContain('href="#faq-programmes"');
  });

  it("the calculator's Startup line opens the startup application, not the bare subscription page", () => {
    const calculator = source('PricingCalculator.astro');
    expect(calculator).toContain('<a href={startupApplyHref()}>');
    expect(calculator).not.toContain('startupPath');
  });

  it('no component says the answer is confirmed at sign-up', () => {
    expect(source('PricingCalculator.astro')).not.toContain('eligibility.confirmed');
  });
});

describe('old billing links and anchors (behaviour)', () => {
  it('an old ?billing= link is harmless: it names no size, and no script reads it', () => {
    const model = sizeItModel();
    for (const search of ['?billing=annual', '?billing=monthly', '?billing=weekly']) {
      expect(sizeItStart(model, '', search)).toEqual({
        audience: 'you',
        counts: model.defaults.you,
        addressed: false,
        own: false,
      });
    }
    for (const file of [
      'PricingPlanTable.astro',
      'PricingSizeIt.astro',
      'PricingBuyerChoice.astro',
    ]) {
      expect(source(file), file).not.toContain('billing=');
    }
  });

  it('a malformed percent-escape in the hash does not throw', () => {
    expect(() => anchorId('#%E0%A4%A')).not.toThrow();
    expect(anchorId('#%E0%A4%A')).toBe('%E0%A4%A');
    expect(() => sizeItStart(sizeItModel(), '#%E0%A4%A', '')).not.toThrow();
    expect(anchorId('#faq-machines')).toBe('faq-machines');
    expect(anchorId('#caf%C3%A9')).toBe('café');
    expect(anchorId('')).toBe('');
  });

  it('the FAQ list reads its hash through the same safe decoder', () => {
    const faq = readFileSync(
      fileURLToPath(new URL('../../FAQSection.astro', import.meta.url)),
      'utf8'
    );
    expect(faq).toContain('anchorId(');
    expect(faq).not.toContain('decodeURIComponent');
  });
});
