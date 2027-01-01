/** The approve page as the MCP host serves it: one fixed shell, no foreign code, its own bundle up to date, and words in every language. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { approvePageBundle, GENERATED } from '../../../scripts/generate-approve-page.js';
import { WK_ACCOUNT_DEFAULT_ORIGIN, WK_MCP_EU_HOST } from '../../config/well-known.generated.js';
import { pageLocale, serveApprovePage } from '../approve-page/serve.js';
import { APPROVE_PAGE_TEXTS } from '../approve-page/texts.js';

const ID = '0b7c9c0e-6f0e-4b55-9d3f-0f3f8a1f2f11';
const HOST = WK_MCP_EU_HOST;
const ACCOUNT = WK_ACCOUNT_DEFAULT_ORIGIN;
const at = (path: string, init?: RequestInit) => new Request(`https://${HOST}${path}`, init);
const serve = (path: string, init?: RequestInit, accountUrl = ACCOUNT) =>
  serveApprovePage(at(path, init), { accountUrl, host: HOST });

describe('the approve page', () => {
  it('runs its own script alone, talks to the account server alone, and is framed by nobody', async () => {
    const answer = serve(`/approve/${ID}`) as Response;
    const policy = answer.headers.get('content-security-policy') ?? '';
    expect(policy.split('; ')).toEqual([
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      `connect-src ${ACCOUNT}`,
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ]);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    const html = await answer.text();
    const sources = [...html.matchAll(/(?:src|href)="([^"]*)"/g)].map(([, source]) => source);
    expect(sources).toEqual(['/approve/page.css', '/approve/page.js']);
    // The only element with a body of its own is data, which a browser does not run.
    const inline = [...html.matchAll(/<script([^>]*)>([^<]+)<\/script>/g)];
    expect(inline.map(([, attributes]) => attributes?.trim())).toEqual([
      'type="application/json" id="config"',
    ]);
  });

  it('serves nothing else under /approve/, takes no other method, and leaves other paths alone', () => {
    for (const path of ['/approve/', '/approve/x', `/approve/${ID}/x`, '/approve/page.map']) {
      expect(serve(path)?.status, path).toBe(404);
    }
    expect(serve(`/approve/${ID}`, { method: 'POST' })?.status).toBe(405);
    expect(serve('/g/eu_1')).toBeUndefined();
  });

  it('is not served where the MCP address is the portal’s own', () => {
    expect(serve(`/approve/${ID}`, {}, `https://${HOST}`)?.status).toBe(404);
  });

  it('takes the first language there is, and turns the page for one written from the right', async () => {
    expect(pageLocale('nb, de-AT;q=0.8, en;q=0.5')).toBe('de');
    expect(pageLocale('constructor')).toBe('en');
    expect(pageLocale(null)).toBe('en');
    const arabic = serve(`/approve/${ID}`, { headers: { 'accept-language': 'ar' } }) as Response;
    expect(await arabic.text()).toContain('<html lang="ar" dir="rtl">');
  });

  it('the bundle is what the sources give', async () => {
    expect(readFileSync(GENERATED, 'utf8') === (await approvePageBundle())).toBe(true);
  });
});

describe('the words of the page', () => {
  const english = APPROVE_PAGE_TEXTS.en as Record<string, string>;
  const placeholders = (text = '') =>
    [...text.matchAll(/\{\{\w+\}\}/g)].map(String).sort((a, b) => a.localeCompare(b));

  it.each(Object.entries(APPROVE_PAGE_TEXTS))(
    '%s has every key with its placeholders',
    (_l, texts) => {
      expect(Object.keys(texts)).toEqual(Object.keys(english));
      for (const [key, text] of Object.entries(texts)) {
        expect(text.trim(), key).not.toBe('');
        expect(placeholders(text), key).toEqual(placeholders(english[key]));
      }
    }
  );
});
