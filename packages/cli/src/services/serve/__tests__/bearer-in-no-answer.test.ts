/**
 * The bearer of a request goes from the command service to the account server and nowhere else: no
 * answer, no header of one and no line the process writes holds it, whichever way a request ends.
 *
 * The real serve app and the real calls to the account server run; the account server's answers,
 * the session store and the machine are fakes.
 */

import { CLI_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { APPROVAL_ATTESTATION_HEADER } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthVerifier } from '../auth.js';
import { createExecutorGrantRecorder } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';

const BEARER = 'rdt_the-bearer-of-this-request';
const ACCOUNT = { accountUrl: 'https://account.test', executorToken: 'rdt_executor' };
const CALLER = {
  active: true,
  scopes: ['proxy:exec'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-1',
  userEmail: 'member@example.com',
  orgRole: 'member',
};
const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cb',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
  encryption: { mode: 'plaintext' },
};

type Answer = () => Response;
interface Account {
  introspect?: Answer;
  grant?: Answer;
}

/** What the account server was sent, and everything the process wrote. */
let sent: string[];
let written: string[];

beforeEach(() => {
  sent = [];
  written = [];
  // The line that names a received request is written too.
  vi.stubEnv('REDIACC_DEBUG', 'proxy');
  const keep = (...args: unknown[]) => {
    written.push(
      args.map((a) => (a instanceof Error ? `${a.stack}` : JSON.stringify(a))).join(' ')
    );
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation(keep);
  }
  for (const stream of [process.stdout, process.stderr]) {
    vi.spyOn(stream, 'write').mockImplementation((chunk) => {
      written.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString());
      return true;
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function boot(account: Account = {}, open?: () => Promise<unknown>) {
  const fetchImpl = ((url: string, init: RequestInit) => {
    sent.push(String(init.body));
    const answer = url.endsWith('/executor-grant') ? account.grant : account.introspect;
    // As fetch rejects: what throws here is no answer at all.
    return Promise.resolve().then(answer ?? (() => Response.json(CALLER)));
  }) as unknown as typeof fetch;
  const deps = {
    mode: 'container',
    auth: new AuthVerifier({ ...ACCOUNT, fetchImpl }),
    sessions: {
      open: open ?? (() => Promise.resolve({ sessionId: 's1', offer: {} })),
      grantCek: () => Promise.resolve(),
      close: () => undefined,
      sealedChannel: () => undefined,
    },
    crypto: serveCrypto,
    executor: { execute: vi.fn() },
    loadConfig: () => Promise.resolve(CONFIG),
    recordGrant: createExecutorGrantRecorder({ ...ACCOUNT, fetchImpl }),
    authorize,
    audit: () => Promise.resolve(),
    detach: () => false,
  } as unknown as ServeDeps;
  return createServeApp(deps);
}

interface Case {
  account?: Account;
  open?: () => Promise<unknown>;
  path?: string;
  body?: unknown;
  headers?: Record<string, string>;
  status: number;
}

const unanswered: Answer = () => {
  throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
};
const refusedBy = (status: number): Answer => {
  return () => Response.json({ error: 'The account server refused.' }, { status });
};
const SEALED_KEY = { v: 3, eph: 'AAAA', salt: 'AAAA', iv: 'AAAA', ct: 'AAAA' };
const GRANT = { path: PROXY_ROUTES.sessionCek('s1'), body: SEALED_KEY };
const run = (pathKey: string) => ({
  path: PROXY_ROUTES.command,
  body: {
    contractVersion: CLI_CONTRACT_VERSION,
    pathKey,
    params: { machine: 'm1' },
    positionals: {},
  },
});

const CASES: [string, Case][] = [
  [
    'a refused sign-in',
    { account: { introspect: () => Response.json({ active: false }) }, status: 401 },
  ],
  [
    'a token that may not run commands',
    {
      account: { introspect: () => Response.json({ ...CALLER, scopes: ['license:read'] }) },
      status: 403,
    },
  ],
  [
    'an introspection the account server fails',
    { account: { introspect: refusedBy(500) }, status: 401 },
  ],
  ['an introspection without an answer', { account: { introspect: unanswered }, status: 500 }],
  [
    'an introspection answered with no JSON',
    { account: { introspect: () => new Response('<html>') }, status: 500 },
  ],
  [
    'a key grant the account server refuses',
    { ...GRANT, account: { grant: refusedBy(403) }, status: 403 },
  ],
  [
    'a key grant the account server fails',
    { ...GRANT, account: { grant: refusedBy(503) }, status: 500 },
  ],
  ['a key grant without an answer', { ...GRANT, account: { grant: unanswered }, status: 500 }],
  [
    'an error nobody foresaw',
    { open: () => Promise.reject(new Error('the store went away')), status: 500 },
  ],
  ['a run of an unknown command', { ...run('repo nonsense'), status: 400 }],
  ['a run the policy refuses', { ...run('repo list'), status: 403 }],
  [
    'a run with the word about an approval from another caller',
    { ...run('repo list'), headers: { [APPROVAL_ATTESTATION_HEADER]: 'a-word' }, status: 403 },
  ],
];

describe('the bearer of a request', () => {
  it.each(CASES)('stands in no answer and no line after %s', async (_what, given) => {
    const app = boot(given.account, given.open);
    const answer = await app.request(given.path ?? PROXY_ROUTES.session, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${BEARER}`,
        'content-type': 'application/json',
        ...given.headers,
      },
      body: JSON.stringify(given.body ?? {}),
    });
    const body = await answer.text();
    expect(answer.status).toBe(given.status);
    expect(JSON.parse(body)).toHaveProperty('error');
    // The account server was asked with it, so there was something to repeat.
    expect(sent.join('\n')).toContain(BEARER);
    expect(JSON.stringify([body, [...answer.headers], written])).not.toContain(BEARER);
  });

  it('control: the line of a received request is among what is read here', async () => {
    const { path, body } = run('repo list');
    await boot().request(path, {
      method: 'POST',
      headers: { authorization: `Bearer ${BEARER}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(written.join('\n')).toContain('[proxy] received path=repo list');
  });
});
