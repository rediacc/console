import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const script = readFileSync(
  new URL('../../../public/scripts/contact-interceptor.js', import.meta.url),
  'utf8'
);

/** Runs the script of the website against one link, and says whether the popup opened. */
function press(href: string, { at = '/en/pricing', asksForPage = false } = {}) {
  let onClick: ((event: unknown) => void) | undefined;
  const openContactModal = vi.fn();
  const preventDefault = vi.fn();
  const window = {
    openContactModal,
    plausible: vi.fn(),
    location: { pathname: at, origin: 'https://site.test' },
  };
  const document = {
    addEventListener: (_: string, listener: (event: unknown) => void) => {
      onClick = listener;
    },
  };
  new Function('window', 'document', script)(window, document);
  const target = {
    tagName: 'A',
    getAttribute: () => href,
    hasAttribute: (name: string) => asksForPage && name === 'data-contact-page',
  };
  onClick?.({ target, preventDefault });
  expect(preventDefault).toHaveBeenCalledTimes(openContactModal.mock.calls.length);
  return openContactModal.mock.calls;
}

describe('a link to the contact page', () => {
  it('opens the popup inside another page, with the subject of the link', () => {
    expect(press('/en/contact')).toEqual([[undefined]]);
    expect(press('/zh-Hant/contact?interest=partnership')).toEqual([['partnership']]);
  });

  it('opens the page where the link asks for it, and on the contact page itself', () => {
    expect(press('/en/contact', { asksForPage: true })).toEqual([]);
    expect(press('/en/contact', { at: '/en/contact' })).toEqual([]);
  });

  it('leaves every other link alone', () => {
    expect(press('/en/company')).toEqual([]);
  });
});

describe('the footer', () => {
  const footer = readFileSync(new URL('../../components/Footer.tsx', import.meta.url), 'utf8');

  it('leads "About us" to the company page and "Contact" to the page, each once', () => {
    expect(footer.match(/\/company`/g)).toHaveLength(1);
    expect(footer).toMatch(/\/company`\}[\s\S]{0,300}organizationLinks\.aboutUs/);
    expect(footer).toMatch(/data-contact-page[\s\S]{0,300}organizationLinks\.contact/);
  });
});
