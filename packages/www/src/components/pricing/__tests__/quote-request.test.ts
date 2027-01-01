/** What the calculator's offer form says about who answers a request (rulings D14 and D27). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import { refusalMessage, replyMessage } from '../quote-request';

const source = readFileSync(
  fileURLToPath(new URL('../PricingCalculator.astro', import.meta.url)),
  'utf8'
);
const script = readFileSync(fileURLToPath(new URL('../quote-form.ts', import.meta.url)), 'utf8');
const calculator = en.pages.pricing.calculator;
const BOTH_SENDERS = 'From a certified partner in your country, or directly from Rediacc.';

describe('replyMessage', () => {
  const messages = { partner: 'p', rediacc: 'r', none: 'n' };
  it('follows the answer of the server, not the form', () => {
    expect(replyMessage('partner-or-rediacc', messages)).toBe('p');
    expect(replyMessage('rediacc', messages)).toBe('r');
    expect(replyMessage(null, messages)).toBe('n');
    expect(replyMessage(undefined, messages)).toBe('n');
  });
});

describe('refusalMessage', () => {
  const labels = {
    quoteError: 'general',
    quoteCountryClosed: 'closed',
    quoteCountryNotYet: 'not yet',
    quoteByReseller: 'reseller',
    quoteYearlyOnly: 'year',
    quoteTextChanged: 'text changed',
  };
  it('has words for a closed country, a month that is not possible and a text that changed, and the general text for every other code', () => {
    expect(refusalMessage('COUNTRY_CLOSED', labels)).toBe('closed');
    expect(refusalMessage('WAY_YEARLY_ONLY', labels)).toBe('year');
    expect(refusalMessage('TEXT_VERSION_CHANGED', labels)).toBe('text changed');
    expect(refusalMessage('COUNTRY_NO_PAYMENT', labels)).toBe('not yet');
    expect(refusalMessage('COUNTRY_BY_RESELLER', labels)).toBe('reseller');
    for (const code of ['BUYER_NAME_CHECK', 'COUNTRY_CHECK', 'constructor', undefined])
      expect(refusalMessage(code, labels)).toBe('general');
  });

  it('tells a reader whose page is older than the text beside the box to load it again', () => {
    expect(source).toMatch(/quoteTextChanged: t\(.*\.quote\.textChanged`\)/);
    expect(calculator.quote.textChanged).toMatch(/Load the page again/);
  });

  it('names no reason: the text also covers countries that no law closes', () => {
    expect(calculator.quote.countryClosed).not.toMatch(/law|sanction|union/i);
  });

  it('the form shows that text only, never the text of the server, and keeps what was typed', () => {
    expect(script).toContain('else statusEl.textContent = refusalMessage(reply?.code, labels);');
    expect(script).not.toMatch(/reply\??\.error|innerHTML|form\.reset/);
  });
});

describe('the form', () => {
  it('has one unticked consent box for every size, naming both senders', () => {
    const boxes = [...source.matchAll(/<input type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toContain('data-pc-share');
    expect(boxes[0]).not.toMatch(/\bchecked\b/);
    expect(calculator.quote).not.toHaveProperty('consentRediacc');
  });

  it('sends the partner code of the link with the quote', () => {
    expect(script).toMatch(/referralCode: partnerCode \?\? undefined/);
  });

  it('says who the offer comes from, in the words agreed for every page', () => {
    expect(calculator.cta.request).toBe('Get an offer');
    expect(calculator.cta.offer).toBe('Get an offer');
    expect(calculator.offer.micro).toContain(
      'From Rediacc, or from a certified partner in your country if you choose it.'
    );
    expect(calculator.offer.done.nextPartner).toContain('certified partner');
    expect(calculator.offer.done.nextPartner).toContain('Rediacc will send you an offer');
    expect(calculator.offer.done.nextPartner).toContain('Without your yes we share nothing');
  });

  it('says that a request with a partner code goes to Rediacc itself', () => {
    expect(calculator.offer.microRediacc).toContain('Rediacc replies');
    expect(calculator.offer.microRediacc).toContain('Nothing is shared with a partner');
    expect(source).toContain(`$('[data-pc-micro="rediacc"]').hidden = !partnerCode`);
  });

  it('Enterprise is offered by both on the card, in the table and in the FAQ', () => {
    const { plans, table, faq } = en.pages.pricing;
    // Its list price per license is public, so no text asks the reader to ask (check-pricing-consistency.ts).
    expect(table).not.toHaveProperty('enterprisePrice');
    expect(plans.enterprise.description).toContain(BOTH_SENDERS);
    expect(table.bestFor.enterprise).toMatch(/certified partner.*Rediacc/);
    const answers = faq.items.map((item) => item.answer).filter((a) => a.includes('Enterprise'));
    for (const answer of answers) expect(answer).not.toMatch(/sold through our partners/);
    expect(answers.some((answer) => /certified partner.*directly from Rediacc/.test(answer))).toBe(
      true
    );
  });

  it('says that the partner may be paid (ruling D14)', () => {
    expect(calculator.offer.partnerPaid).toContain('may pay');
    expect(calculator.offer.partnerPaid).toContain('price stays the same');
    expect(source).toContain('data-pc-partner-paid');
  });

  it('names no single partner', () => {
    expect(JSON.stringify(calculator.offer.done)).not.toContain('{{partner}}');
  });
});
