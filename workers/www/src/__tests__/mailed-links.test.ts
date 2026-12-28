/**
 * The account server writes links to its own API into mails and answers. Those built on the host of the request lead to
 * this Worker whenever the request came through it, so each of them has to get through. The links are read from the
 * source of the account server: a new one is red until it stands here with a sample, or with the host that serves it.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { WK_SITE_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';
import worker from '../index';

const source = fileURLToPath(new URL('../../../../private/account/src/', import.meta.url).href);

function* filesOf(folder: string): Generator<string> {
  for (const name of readdirSync(join(source, folder))) {
    const path = join(folder, name);
    if (name === '__tests__') continue;
    if (statSync(join(source, path)).isDirectory()) yield* filesOf(path);
    else if (name.endsWith('.ts')) yield path;
  }
}

/** `pricing/quotes/*` for `${baseUrl}/account/api/v1/pricing/quotes/${number}`; the query is part of it. */
const links = new Set<string>();
for (const folder of ['routes', 'services', 'email']) {
  for (const file of filesOf(folder)) {
    const text = readFileSync(join(source, file), 'utf8');
    for (const [, rest] of text.matchAll(/\}\/account\/api\/v1\/((?:[^`$]|\$\{[^}]*\}?)*)/g)) {
      links.add(rest.replace(/\$\{[\s\S]*?(\}|$)/g, '*'));
    }
  }
}

const TOKEN = 'a1'.repeat(32);
const QUOTE = 'pricing/quotes/PQ-20261222-86C4Z1GT';
/** Built on the host of the request, with a sample of what is mailed. */
const THROUGH_HERE: Record<string, string> = {
  'newsletter/confirm/*': `newsletter/confirm/${TOKEN}`,
  'newsletter/unsubscribe/*': `newsletter/unsubscribe/${TOKEN}`,
  'pricing/quotes/*/pdf?token=*': `${QUOTE}/pdf?token=${TOKEN}`,
  'pricing/quotes/*/partner?*': `${QUOTE}/partner?token=${TOKEN}&words=2026-12-23`,
};
/** Built on the origin of the portal, which serves the whole API. */
const ON_THE_PORTAL = [
  'account-lifecycle/data-copy/*',
  'contract-transfer/*', // no transfer starts without the origin of the portal
  'statements/unsubscribe/*',
] as const;

describe('the links the account server mails', () => {
  test('are all known here', () => {
    expect(links).toEqual(new Set([...Object.keys(THROUGH_HERE), ...ON_THE_PORTAL]));
  });

  test.each(Object.entries(THROUGH_HERE))(
    '%s reaches the account server',
    async (_link, sample) => {
      const fetch = vi.fn((request: Request) => Promise.resolve(new Response(request.url)));
      const url = `${WK_SITE_ORIGIN}/account/api/v1/${sample}`;
      const env = { ASSETS: { fetch: vi.fn() }, ACCOUNT: { fetch } };
      const answer = await worker.fetch(
        new Request(url),
        env as unknown as Parameters<typeof worker.fetch>[1]
      );
      expect(answer.status).toBe(200);
      expect(await answer.text()).toBe(url);
    }
  );
});
