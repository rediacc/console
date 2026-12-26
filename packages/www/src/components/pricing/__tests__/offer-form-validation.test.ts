/**
 * The pricing offer form leans on the browser to check its fields (no `novalidate`), so an empty
 * or malformed email is blocked before the submit handler runs. These tests read the component
 * source and fail if the attribute comes back or a field loses its constraint.
 */
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(
  fileURLToPath(new URL('../PricingCalculator.astro', import.meta.url)),
  'utf8'
);

const script = readFileSync(fileURLToPath(new URL('../quote-form.ts', import.meta.url)), 'utf8');

/** What a press does while the script of the form may still be on its way. */
const EARLY =
  /quoteForm\.addEventListener\('submit', \(event\) => \{(.*?)\n {4}\}\);/s.exec(source)?.[1] ?? '';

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

  it('is never sent by the browser itself, also before its script has arrived', () => {
    expect(EARLY).toMatch(/^\s*event\.preventDefault\(\);/);
    expect(source).toContain("import('./quote-form')");
    expect(source).not.toMatch(/import (?!type)[^;]*from '\.\/quote-form'/);
  });

  it('keeps a press before its script has arrived, and sends it once', async () => {
    const press = (load: () => Promise<{ opened: () => void }>, wired = false) => {
      const at = {
        ...{ event: { preventDefault: vi.fn() }, statusEl: { textContent: '' } },
        submitButton: { disabled: false },
        quoteForm: { requestSubmit: vi.fn() },
        ...{ forgetOffer: vi.fn(), opened: vi.fn() },
      };
      const run = new Function(
        ...['event', 'wired', 'statusEl', 'submitButton', 'labels', 'loadOffer', 'forgetOffer'],
        'quoteForm',
        `return (${stripTypeScriptTypes(`() => {${EARLY}}`)})()`
      );
      const labels = { quoteWorking: 'working', quoteError: 'error' };
      run(
        ...[at.event, wired, at.statusEl, at.submitButton, labels, load],
        at.forgetOffer,
        at.quoteForm
      );
      return at;
    };
    let arrive = (_form: { opened: () => void }) => {};
    const opened = vi.fn();
    const slow = press(() => new Promise((resolve) => (arrive = resolve)));
    expect([slow.statusEl.textContent, slow.submitButton.disabled]).toEqual(['working', true]);
    expect(slow.quoteForm.requestSubmit).not.toHaveBeenCalled();
    arrive({ opened });
    await vi.waitFor(() => expect(slow.quoteForm.requestSubmit).toHaveBeenCalledTimes(1));
    expect(opened).toHaveBeenCalledTimes(1);
    expect(slow.submitButton.disabled).toBe(false);

    const failed = press(() => Promise.reject(new Error('offline')));
    await vi.waitFor(() => expect(failed.statusEl.textContent).toBe('error'));
    expect(failed.submitButton.disabled).toBe(false);
    expect(failed.forgetOffer).toHaveBeenCalledTimes(1);
    expect(failed.quoteForm.requestSubmit).not.toHaveBeenCalled();

    // With the script there, that one sends.
    const ready = press(() => Promise.resolve({ opened }), true);
    expect(ready.event.preventDefault).toHaveBeenCalledTimes(1);
    expect(ready.statusEl.textContent).toBe('');
  });

  it('requires an email of type email', () => {
    const email = inputTag('data-pc-email');
    expect(email).toMatch(/type="email"/);
    expect(email).toMatch(/\brequired\b/);
    expect(email).toMatch(/maxlength="254"/);
  });

  it('bounds the company field and toggles required with the share box', () => {
    expect(inputTag('data-pc-company')).toMatch(/maxlength="256"/);
    expect(script).toMatch(/companyInput\.required\s*=\s*shareBox\.checked/);
  });
});
