/**
 * The session-open route hands the executor-certificate header to the session store (review 881e5c89.1): a
 * company executor's certificate reaches `sessions.open` as the fourth argument, and an absent or malformed header
 * reaches it as undefined. Only the account server and the session store are fakes.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { EXECUTOR_CERT_HEADER, encodeExecutorCertHeader } from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import { AuthVerifier } from '../auth.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';

const OWNER = {
  active: true,
  scopes: ['proxy:exec'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};
const CERT = { payload: 'p', rootKeyId: 'root-1', signature: 's' };

function boot() {
  const open = vi.fn(() => Promise.resolve({ sessionId: 's1', offer: { pub: 'k' } }));
  const deps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: (() => Promise.resolve(Response.json(OWNER))) as unknown as typeof fetch,
    }),
    sessions: { open },
    crypto: serveCrypto,
    executor: { execute: vi.fn() },
    loadConfig: vi.fn(),
    authorize,
    audit: () => Promise.resolve(),
    detach: () => false,
  } as unknown as ServeDeps;
  return { open, app: createServeApp(deps) };
}

function openSession(app: ReturnType<typeof boot>['app'], cert?: string) {
  return app.request(PROXY_ROUTES.session, {
    method: 'POST',
    headers: {
      authorization: 'Bearer rdt_caller',
      'content-type': 'application/json',
      ...(cert === undefined ? {} : { [EXECUTOR_CERT_HEADER]: cert }),
    },
    body: '{}',
  });
}

describe('POST session: executor certificate header', () => {
  it('passes a well-formed certificate to sessions.open', async () => {
    const { open, app } = boot();
    const response = await openSession(app, encodeExecutorCertHeader(CERT));
    expect(response.status).toBe(200);
    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0] as unknown[])[3]).toEqual(CERT);
  });

  it('passes undefined for an absent or malformed header', async () => {
    const { open, app } = boot();
    await openSession(app);
    await openSession(app, 'not-base64-json');
    expect(open).toHaveBeenCalledTimes(2);
    for (const call of open.mock.calls as unknown[][]) expect(call[3]).toBeUndefined();
  });
});
