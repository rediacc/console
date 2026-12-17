/**
 * The session grant a container executor needs before it runs a command: open a session, verify
 * the executor identity's signed offer, and post a v3 grant to the offered key. The grant seals no
 * key (PLAN-config-unlock-security Design E4): its ECDH yields only the session's sealed exec
 * channel (Design E2), kept in this process alone, and each request then carries the keys it needs
 * beside it (proxy-slice-run.ts). The CEK never leaves this process. Split out of ProxyClient,
 * which supplies the transport; beside it, the clear run descriptor a sealed command carries and
 * the reading of a clear refusal as a lost session.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import { type CommandRequest, PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  describeRun,
  ExecChannelClient,
  ExecutorIdentityError,
  encodeRunDescriptor,
  execChannelGrantEncrypt,
  executorSessionBinding,
  executorTargetForHost,
  fromBase64,
  RUN_DESCRIPTOR_HEADER,
  type RunSlice,
  stepKeyOfSlice,
  verifyExecutorSessionOffer,
} from '@rediacc/shared/config-crypto';
import {
  describeProxyFailure,
  ExecutorSessionUnknownError,
  throwIfSessionUnknown,
  toArrayBuffer,
} from './proxy-client-support.js';
import { createSealedProxySession, type SealedProxySession } from './proxy-sealed-session.js';

/** What a grant needs of its client. */
export interface GrantContext {
  baseUrl: string;
  getOrgId: (() => Promise<string | undefined>) | undefined;
  post: (path: string, body: unknown) => Promise<Response>;
  fetchTimed: (url: string, init: RequestInit) => Promise<Response>;
}

/** The session the executor opened, read from its answer. */
async function openedSession(answer: Response): Promise<{ sessionId: string; offer: unknown }> {
  if (!answer.ok) throw new Error(await describeProxyFailure(answer));
  const body = (await answer.json().catch(() => null)) as {
    sessionId?: unknown;
    offer?: unknown;
  } | null;
  if (typeof body?.sessionId !== 'string') {
    throw new ExecutorIdentityError(
      'The executor returned a malformed session.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  return { sessionId: body.sessionId, offer: body.offer };
}

/**
 * Open a session at a container executor and grant it a v3 handoff: bound to a key the executor
 * identity signed for this session, org and target, sealing no key, and whose ECDH yields the
 * session's sealed channel, kept in this process alone.
 */
export async function grantExecutorSession(context: GrantContext): Promise<SealedProxySession> {
  // The org is this login's own record, never the executor's or the account server's word for it.
  const orgId = await context.getOrgId?.();
  if (!orgId) {
    throw new ExecutorIdentityError(
      'Granting a session at a container executor needs the organization of this login, and the stored login names none. Run "rdc auth login", then retry.',
      'EXECUTOR_IDENTITY_ORG_UNKNOWN'
    );
  }
  const host = new URL(context.baseUrl).host;
  const target = executorTargetForHost(host);
  const { sessionId, offer } = await openedSession(await context.post(PROXY_ROUTES.session, {}));

  // A key substituted on the way is refused here (shared executor-identity.ts), before any grant is sealed.
  const { claims } = await verifyExecutorSessionOffer(offer, {
    sessionId,
    orgId,
    target,
    host,
    now: Date.now(),
  });
  const executorKey = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(fromBase64(claims.ephemeralPub)),
    { name: 'X25519' },
    false,
    []
  );
  const channelContext = { sessionId, orgId, target: claims.target };
  const sealed = await execChannelGrantEncrypt(executorKey, executorSessionBinding(channelContext));

  const granted = await context.post(PROXY_ROUTES.sessionCek(sessionId), sealed.blob);
  if (!granted.ok) throw new Error(await describeProxyFailure(granted));
  return createSealedProxySession(
    sessionId,
    new ExecChannelClient(sealed.channel, channelContext),
    context.fetchTimed
  );
}

/**
 * The clear run descriptor of a sealed command (X-Console-Run): the executor recomputes it from
 * the request it opens, under the step key the run's slice carries, and refuses one that differs.
 * The digest is keyed under that same key (AP17), so it equals the one the tap raised.
 */
export async function runDescriptorHeaders(
  request: CommandRequest,
  slice: RunSlice | undefined
): Promise<Record<string, string>> {
  const entry = getCommand(request.pathKey);
  if (!entry) return {};
  const run = await describeRun(
    entry,
    {
      pathKey: request.pathKey,
      requestId: request.requestId ?? '',
      params: request.params,
      positionals: request.positionals ?? {},
    },
    stepKeyOfSlice(slice)
  );
  return { [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(run) };
}

/** Whether a clear answer says the session is gone or its channel fell out of step. */
export async function sessionLost(response: Response): Promise<boolean> {
  if (response.status !== 404 && response.status !== 400) return false;
  try {
    await throwIfSessionUnknown(response);
    return false;
  } catch (error) {
    if (error instanceof ExecutorSessionUnknownError) return true;
    throw error;
  }
}
