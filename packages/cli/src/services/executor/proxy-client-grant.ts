/**
 * The config-key grant a container executor needs before it runs a command:
 * open a session, verify the executor identity's signed offer, and seal the CEK
 * to the offered key. Split out of ProxyClient, which supplies the transport.
 */

import { PROXY_ROUTES, type ServerInfo } from '@rediacc/shared/cli-contract/wire';
import {
  cekHandoffEncrypt,
  ExecutorIdentityError,
  executorSessionBinding,
  executorTargetForHost,
  exportAesKey,
  fromBase64,
  verifyExecutorSessionOffer,
} from '@rediacc/shared/config-crypto';
import { describeProxyFailure, toArrayBuffer } from './proxy-client-support.js';

/** What the grant needs from the client that owns the connection. */
export interface GrantContext {
  baseUrl: string;
  getCek: (() => Promise<CryptoKey>) | undefined;
  getOrgId: (() => Promise<string | undefined>) | undefined;
  serverInfo: () => Promise<ServerInfo>;
  post: (path: string, body: unknown) => Promise<Response>;
}

export async function grantExecutorSession(
  ctx: GrantContext
): Promise<{ mode: 'container' | 'daemon'; sessionId?: string }> {
  const info = await ctx.serverInfo();
  const getCek = ctx.getCek;
  if (info.mode !== 'container' || !getCek) return { mode: 'daemon' };

  // The org is this login's own record, never the executor's or the account server's word for it.
  const orgId = await ctx.getOrgId?.();
  if (!orgId) {
    throw new ExecutorIdentityError(
      'Granting the config key to a container executor needs the organization of this login, and the stored login names none. Run "rdc auth login", then retry.',
      'EXECUTOR_IDENTITY_ORG_UNKNOWN'
    );
  }
  const target = executorTargetForHost(new URL(ctx.baseUrl).host);

  const opened = await ctx.post(PROXY_ROUTES.session, {});
  if (!opened.ok) throw new Error(await describeProxyFailure(opened));
  const body = (await opened.json().catch(() => null)) as {
    sessionId?: unknown;
    offer?: unknown;
  } | null;
  if (typeof body?.sessionId !== 'string') {
    throw new ExecutorIdentityError(
      'The executor returned a malformed session.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  const sessionId = body.sessionId;

  // Seal only to a key the executor identity signed for this session, org and target (shared executor-identity.ts): a key substituted on the way is refused here, before the CEK is read.
  const { claims } = await verifyExecutorSessionOffer(body.offer, {
    sessionId,
    orgId,
    target,
    now: Date.now(),
  });
  const executorKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(fromBase64(claims.ephemeralPub)),
    { name: 'X25519' },
    false,
    []
  );
  const sealed = await cekHandoffEncrypt(
    await exportAesKey(await getCek()),
    executorKey,
    executorSessionBinding({ sessionId, orgId, target: claims.target })
  );

  const granted = await ctx.post(PROXY_ROUTES.sessionCek(sessionId), sealed);
  if (!granted.ok) throw new Error(await describeProxyFailure(granted));
  return { mode: 'container', sessionId };
}
