/**
 * Every fixed account path the container's `rdc serve` calls, read from the executor's own source, checked against the real allowlist.
 *
 * Bench, 2026-11-30: the executor posted each sealed AI chat message to `POST /console/ai/messages` (packages/cli/src/services/ai/recorder.ts), the egress answered 403 `route-not-allowed` because the route was never allowlisted, and no conversation was ever stored. A path the executor calls and the egress refuses fails here instead of on a deploy.
 */

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import { EXECUTOR_TOKEN_PLACEHOLDER, forwardAccountEgress } from '../egress';
import { resetIssuedTokenCache } from '../issued-token';
import { API, setup } from './helpers/egress-harness';

beforeEach(() => {
  resetIssuedTokenCache();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const CLI_SRC = new URL('../../../../packages/cli/src/', import.meta.url).pathname;

/**
 * The executor's directories: the serve app, the AI loop it hosts, and the remote config adapter whose `POST /configs/session` the executor's config reads go through (it left `services/` for `adapters/`, 2026-12). The `commands/` tree is the interactive CLI and never runs in the container, so its account calls are not the executor's.
 */
const SCANNED = [
  join(CLI_SRC, 'services/serve'),
  join(CLI_SRC, 'services/ai'),
  join(CLI_SRC, 'adapters'),
];

/** Every non-test `.ts` file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : [];
  });
}

/** The fixed account paths (no interpolation after them) in code lines, comments excluded, relative to `/account/api/v1`. */
function scanFixedPaths(source: string): string[] {
  const found = new Set<string>();
  for (const line of source.split('\n')) {
    const code = line.trim();
    if (code.startsWith('*') || code.startsWith('/*') || code.startsWith('//')) continue;
    for (const match of code.matchAll(
      /(?:\/account\/api\/v1|\$\{API\})(\/[A-Za-z0-9_/.?=&%-]+)['`]/g
    )) {
      found.add(match[1] as string);
    }
  }
  return [...found];
}

/** Code-unit order, spelled out. */
const byText = (a: string, b: string): number => Number(a > b) - Number(a < b);

function executorPaths(roots: readonly string[] = SCANNED): string[] {
  const all = roots
    .flatMap((dir) => sources(dir))
    .flatMap((file) => scanFixedPaths(readFileSync(file, 'utf8')));
  return [...new Set(all)].sort(byText);
}

/** The executor-bearer calls: the placeholder leaves as the issued token. */
const BEARER = [
  '/agent-grant-intents',
  '/configs/agent-session',
  '/configs/executor-grant',
  '/configs/executor-token',
  '/console/ai/messages',
  '/console/ai/usage',
  '/console/runs/events',
  '/licenses/audit-events',
  '/proxy/introspect',
] as const;

/** The config-token calls with a fixed path, by method: no Authorization travels. */
const CONFIG_TOKEN: Record<string, string> = {
  '/configs': 'GET',
  '/configs/session': 'POST',
};

/** A base the executor completes itself (packages/cli/src/services/serve/mcp-approval.ts): what it adds is tested below. */
const COMPLETED = ['/action-requests'] as const;

describe('the account paths the executor calls are admitted by the egress', () => {
  it('the scan reads a code literal and skips a comment', () => {
    expect(scanFixedPaths("const P = '/account/api/v1/console/ai/messages';")).toEqual([
      '/console/ai/messages',
    ]);
    expect(scanFixedPaths(' * `/account/api/v1/never/called` in prose')).toEqual([]);
    // A dot or a query string does not hide a fixed path from the scan (review ebb9dfdb.2).
    expect(scanFixedPaths("const P = '/account/api/v1/files/export.json';")).toEqual([
      '/files/export.json',
    ]);
    expect(scanFixedPaths('fetch(`${API}/console/runs/events?since=0`)')).toEqual([
      '/console/runs/events?since=0',
    ]);
    // An interpolated tail is still not a fixed path.
    expect(scanFixedPaths('fetch(`${API}/console/runs/${id}`)')).toEqual([]);
    expect(scanFixedPaths('fetch(`${base}${API}/configs/agent-session`, {')).toEqual([
      '/configs/agent-session',
    ]);
  });

  it('finds exactly the known paths, so a new one is classified here before it ships', () => {
    expect(executorPaths()).toEqual(
      [...BEARER, ...COMPLETED, ...Object.keys(CONFIG_TOKEN)].sort(byText)
    );
  });

  it('control: a path planted in a scanned root is found, and one outside every root is not', () => {
    const planted = mkdtempSync(join(tmpdir(), 'egress-scan-'));
    mkdirSync(join(planted, 'inside'));
    writeFileSync(join(planted, 'inside', 'a.ts'), "fetch('/account/api/v1/planted/path');\n");
    mkdirSync(join(planted, 'outside'));
    writeFileSync(join(planted, 'outside', 'b.ts'), "fetch('/account/api/v1/unscanned/path');\n");
    expect(executorPaths([join(planted, 'inside')])).toEqual(['/planted/path']);
    expect(executorPaths([...SCANNED, join(planted, 'inside')])).toContain('/planted/path');
    expect(executorPaths()).not.toContain('/unscanned/path');
    expect(executorPaths([join(planted, 'outside')])).toEqual(['/unscanned/path']);
  });

  it.each(BEARER)(
    'forwards POST %s with the issued token in place of the placeholder',
    async (path) => {
      const { env, seen } = setup();
      const response = await forwardAccountEgress(
        new Request(`${API}${path}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${EXECUTOR_TOKEN_PLACEHOLDER}` },
          body: '{}',
        }),
        env,
        'org-a'
      );
      expect(response.status, path).toBe(200);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.headers.get('authorization')).toBe('Bearer rdt_for_org-a');
    }
  );

  it.each(Object.entries(CONFIG_TOKEN))(
    'forwards %s (%s) with its config token',
    async (path, method) => {
      const { env, seen } = setup();
      const response = await forwardAccountEgress(
        new Request(`${API}${path}`, {
          method,
          headers: { 'x-config-token': 'ct-1' },
          ...(method === 'GET' ? {} : { body: '{}' }),
        }),
        env,
        'org-a'
      );
      expect(response.status, path).toBe(200);
      expect(seen).toHaveLength(1);
    }
  );

  describe('what an outside AI may ask its person to approve', () => {
    const ID = '0f8b2c1e-7a44-4c55-9d11-3b1c2d4e5f60';
    const send = async (
      method: string,
      path: string,
      { bearer = false, body = '{}' }: { bearer?: boolean; body?: string } = {}
    ) => {
      const { env, seen } = setup();
      const response = await forwardAccountEgress(
        new Request(`${API}/action-requests${path}`, {
          method,
          headers: bearer ? { authorization: `Bearer ${EXECUTOR_TOKEN_PLACEHOLDER}` } : {},
          ...(method === 'GET' ? {} : { body }),
        }),
        env,
        'org-a'
      );
      return { response, seen };
    };

    it('the request leaves with the issued token, the poll with none', async () => {
      const raised = await send('POST', '/grant', { bearer: true });
      expect(raised.response.status).toBe(200);
      expect(raised.seen[0]?.headers.get('authorization')).toBe('Bearer rdt_for_org-a');
      const polled = await send('POST', `/${ID}/poll`);
      expect(polled.response.status).toBe(200);
      expect(polled.seen).toHaveLength(1);
      expect(polled.seen[0]?.headers.get('authorization')).toBeNull();
    });

    it("the executor's source makes these two calls and no other", () => {
      const source = readFileSync(join(CLI_SRC, 'services/serve/mcp-approval.ts'), 'utf8');
      expect(source.match(/await post\(/g)).toHaveLength(2);
      expect(source).toContain("await post(sessions, '/grant', ");
      expect(source).toMatch(/const path = `\/\$\{.+\}\/poll`;/);
      expect(source).toContain('await post(sessions, path, ');
    });

    it.each([
      ['POST', ''],
      ['GET', '/grant'],
      ['GET', `/${ID}`],
      ['GET', `/${ID}/own`],
      ['GET', `/${ID}/poll`],
      ['POST', `/${ID}/challenge`],
      ['POST', `/${ID}/decide`],
      ['POST', `/${ID}/poll/x`],
      ['POST', '/not-an-id/poll'],
    ])('the rest stays closed: %s action-requests%s', async (method, path) => {
      const { response, seen } = await send(method, path, { bearer: true });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ reason: 'route-not-allowed' });
      expect(seen).toEqual([]);
    });

    it('no request without its token, no poll with a query or a long body', async () => {
      expect((await send('POST', '/grant')).response.status).toBe(403);
      expect((await send('POST', `/${ID}/poll?x=1`)).response.status).toBe(403);
      const long = await send('POST', `/${ID}/poll`, { body: 'x'.repeat(5000) });
      expect(long.response.status).toBe(413);
      expect(long.seen).toEqual([]);
    });
  });

  it('control: a GET on the AI messages route, and a query on it, are refused with nothing forwarded', async () => {
    const { env, seen } = setup();
    const send = (method: string, query = '') =>
      forwardAccountEgress(
        new Request(`${API}/console/ai/messages${query}`, {
          method,
          headers: { authorization: `Bearer ${EXECUTOR_TOKEN_PLACEHOLDER}` },
          ...(method === 'POST' ? { body: '{}' } : {}),
        }),
        env,
        'org-a'
      );
    const get = await send('GET');
    expect(get.status).toBe(403);
    expect(await get.json()).toMatchObject({ reason: 'route-not-allowed' });
    const withQuery = await send('POST', '?conversationId=x');
    expect(withQuery.status).toBe(403);
    expect(await withQuery.json()).toMatchObject({
      reason: 'query-not-allowed',
    });
    expect(seen).toEqual([]);
  });
});
