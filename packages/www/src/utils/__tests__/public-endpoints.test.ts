import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function* filesOf(folder: string): Generator<string> {
  for (const name of readdirSync(join(root, folder))) {
    const path = `${folder}/${name}`;
    if (name === '__tests__' || name === 'i18n' || name === 'content') continue;
    if (statSync(join(root, path)).isDirectory()) yield* filesOf(path);
    else if (/\.(ts|tsx|astro)$/.test(name)) yield path;
  }
}

/** Every address of the account server that a page of the website asks, as `/contact/submit`. */
const asked = new Set<string>();
for (const file of filesOf('packages/www/src')) {
  const text = read(file)
    .split('\n')
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n');
  for (const [, path] of text.matchAll(/account\/api\/v1(\/[a-z][a-z/-]*[a-z])/g)) asked.add(path);
  // The price calculator puts its addresses together: `${api}/pricing/quote`.
  if (file.includes('/pricing/')) {
    for (const [, path] of text.matchAll(/\$\{api\}(\/pricing\/[a-z]+)/g)) asked.add(path);
  }
}

describe('the website and the account server', () => {
  const worker = read('workers/www/src/index.ts');
  const listed = new Set(
    [...worker.matchAll(/'\/account\/api\/v1(\/[a-z/-]+)'/g)].map(([, path]) => path)
  );

  it('finds the addresses', () => {
    expect([...asked]).toEqual(
      expect.arrayContaining(['/contact/submit', '/contract-notices', '/pricing/quote'])
    );
  });

  it('lets every address of a page through, so that no form ends at "gone"', () => {
    const open = (path: string) =>
      listed.has(path) ||
      [...listed].some((start) => start.endsWith('/') && path.startsWith(start));
    expect([...asked].filter((path) => !open(path))).toEqual([]);
  });
});

/** What a page sends or asks without a captcha, and why. Everything else needs one on the server. */
const WITHOUT_CAPTCHA: Record<string, string> = {
  '/contract-notices':
    'Cancelling and withdrawing must be as easy as ordering (BGB 312k, 356a); a limit and a hidden field stand there.',
  '/availability': 'Reads a public table.',
  '/partners/directory': 'Reads the public directory.',
  '/pricing/vat': 'Reads the VAT rate of a country.',
};
const ROUTE_FILES: Record<string, string> = {
  '/contact/submit': 'contact.ts',
  '/newsletter/subscribe': 'newsletter.ts',
  '/newsletter/lead-magnet': 'newsletter.ts',
  '/partner/apply': 'partner-apply.ts',
  '/reseller-applications': 'reseller-applications.ts',
  '/pricing/quote': 'pricing-public.ts',
};

describe('the forms of the website', () => {
  it('are each checked by the server, or have a written reason', () => {
    for (const path of asked) {
      if (path in WITHOUT_CAPTCHA) continue;
      const file = ROUTE_FILES[path];
      expect(file, `${path} is new: add a captcha on the server, or a reason above`).toBeDefined();
      const route = `private/account/src/routes/${file}`;
      expect(existsSync(join(root, route)), route).toBe(true);
      const source = read(route);
      const last = path.split('/').at(-1)!;
      const own = source.includes(`post('/${last}'`)
        ? source.slice(source.indexOf(`post('/${last}'`))
        : source;
      expect(own.slice(0, 600), path).toMatch(/requireTurnstile|[cC]aptcha|verifyTurnstile/);
    }
  });

  it('names no reason for an address that nobody asks any more', () => {
    for (const path of [...Object.keys(WITHOUT_CAPTCHA), ...Object.keys(ROUTE_FILES)]) {
      expect(asked, path).toContain(path);
    }
  });
});
