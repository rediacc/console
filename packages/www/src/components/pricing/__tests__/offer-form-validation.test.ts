/**
 * The pricing offer form leans on the browser to check its fields (no `novalidate`), so an empty
 * or malformed email is blocked before the submit handler runs. These tests read the component
 * source and fail if the attribute comes back or a field loses its constraint.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  fileURLToPath(new URL('../PricingCalculator.astro', import.meta.url)),
  'utf8'
);

const formTag = /<form\b[^>]*\bdata-pc-quote\b[^>]*>/.exec(source)?.[0] ?? '';
const inputTag = (marker: string): string =>
  new RegExp(`<input\\b[^>]*\\b${marker}\\b[^>]*>`).exec(source)?.[0] ?? '';

describe('pricing offer form validation', () => {
  it('finds the offer form', () => {
    expect(formTag).not.toBe('');
  });

  it('does not set novalidate', () => {
    expect(formTag).not.toMatch(/\bnovalidate\b/);
  });

  it('requires an email of type email', () => {
    const email = inputTag('data-pc-email');
    expect(email).toMatch(/type="email"/);
    expect(email).toMatch(/\brequired\b/);
    expect(email).toMatch(/maxlength="254"/);
  });

  it('bounds the company field and toggles required with the share box', () => {
    expect(inputTag('data-pc-company')).toMatch(/maxlength="256"/);
    expect(source).toMatch(/companyInput\.required\s*=\s*shareBox\.checked/);
  });
});
