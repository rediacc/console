/**
 * The free Professional calls to action open the portal application (operator decision
 * 2026-12-17): the subscription page with `apply=free-professional` and the kind as query
 * parameters, never a hash, which the portal's sign-in round trip would drop.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FREE_PROFESSIONAL_ELIGIBILITY_KINDS } from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import { anchorId, billingFromSearch, wireBillingLinks } from '../anchor-links';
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
    expect(toggle).toContain('wireBillingLinks(');
  });

  it('no component says the answer is confirmed at sign-up', () => {
    expect(source('PricingCalculator.astro')).not.toContain('eligibility.confirmed');
  });
});

describe('billing period links (behaviour)', () => {
  type Listener = (event: {
    target: {
      closest(s: string): { dataset: { billingPeriod?: string }; hash: string } | null;
    } | null;
  }) => void;
  const setup = (
    search: string,
    sections: Record<string, string> = { 'plan-table': 'section' }
  ) => {
    let listener: Listener | undefined;
    const chosen: [unknown, string][] = [];
    const doc = {
      addEventListener: (_type: 'click', l: Listener) => {
        listener = l;
      },
      getElementById: (id: string) => sections[id] ?? null,
    };
    wireBillingLinks(doc, search, (root, period) => chosen.push([root, period]));
    const click = (link: { dataset: { billingPeriod?: string }; hash: string } | null) =>
      listener?.({ target: { closest: () => link } });
    return { chosen, doc, click };
  };

  it('switches to Annual from ?billing=annual on load', () => {
    const { chosen, doc } = setup('?billing=annual');
    expect(chosen).toEqual([[doc, 'annual']]);
  });

  it('ignores an unknown ?billing= value', () => {
    expect(setup('?billing=weekly').chosen).toEqual([]);
    expect(billingFromSearch('')).toBeNull();
    expect(billingFromSearch('?billing=monthly')).toBe('monthly');
  });

  it('a data-billing-period link chooses the period inside the section its hash names', () => {
    const { chosen, click } = setup('');
    click({ dataset: { billingPeriod: 'annual' }, hash: '#plan-table' });
    expect(chosen).toEqual([['section', 'annual']]);
  });

  it('does nothing for a link without a period, a hash, or a known section', () => {
    const { chosen, click } = setup('');
    click(null);
    click({ dataset: {}, hash: '#plan-table' });
    click({ dataset: { billingPeriod: 'annual' }, hash: '' });
    click({ dataset: { billingPeriod: 'annual' }, hash: '#missing' });
    click({ dataset: { billingPeriod: 'yearly' }, hash: '#plan-table' });
    expect(chosen).toEqual([]);
  });

  it('a malformed percent-escape in the hash does not throw', () => {
    const { chosen, click } = setup('', { '%E0%A4%A': 'odd' });
    expect(() => click({ dataset: { billingPeriod: 'annual' }, hash: '#%E0%A4%A' })).not.toThrow();
    expect(chosen).toEqual([['odd', 'annual']]);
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
