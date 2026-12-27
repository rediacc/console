/**
 * Box E7 (PLAN-config-unlock-security Design E2-E3): the executor opens and seals every body of a
 * sealed session. A v3 grant seals the session; a clear request on it is refused without spending
 * a counter; frames open only in counter order; the answer is sealed under the request's counter;
 * the run descriptor must match the opened request; an approval must be for the exact run and
 * vouched for; and the grant index never hands a sealed session's key to a clear request.
 *
 * The real serve app runs over real HTTP; the account server and renet are fakes.
 */

import { CLI_CONTRACT_VERSION, getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  APPROVAL_ATTESTATION_HEADER,
  APPROVAL_ATTESTATION_TTL_MS,
  approvalChallenge,
  type ExecChannelClient as Client,
  describeRun,
  ExecChannelClient,
  type ExecRequestFrame,
  encodeFrameHeader,
  encodeRunDescriptor,
  newApprovalNonce,
  openResponseStream,
  RUN_DESCRIPTOR_HEADER,
  type RunDescriptor,
  type RunSlice,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  SEALED_RESPONSE_CONTENT_TYPE,
  type SealedApproval,
  type SignedSessionOffer,
  sealRequest,
  signApprovalAttestation,
  stepKeyOfSlice,
  toBase64,
  toBase64Url,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-sealed-channel-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import type { ExecuteOptions } from '../../executor/types.js';
import { offerClaims, sealToOfferWithChannel } from './grant-fixture.js';
import { cutRunSlice } from './slice-fixture.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  type FakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
  OWNER_TOKEN,
  withStepKey,
} from './writeback-harness.js';

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c9',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: {
            latest: {
              repositoryGuid: '11111111-1111-4111-8111-111111111111',
              credential: 'shop-credential',
            },
          },
        },
      },
    },
    state: { repos: { shop: { latest: { networkId: 2816 } } } },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

/** What a delete of `shop` answers: it is kept until then. */
const KEPT = JSON.stringify({
  guid: '11111111-1111-4111-8111-111111111111',
  until: '2027-01-01T20:15:00Z',
  earliestEnd: '2027-01-01T20:15:00Z',
  sizeOnlyHere: null,
});
const OK = ({ functionName }: ExecuteOptions) => ({
  success: true,
  exitCode: 0,
  durationMs: 1,
  stdout: functionName === 'repository_delete_keep' ? KEPT : '{"repositories":[]}',
});

interface Sealed {
  executor: ContainerExecutor;
  store: FakeConfigStore;
  calls: ExecuteOptions[];
  sessionId: string;
  client: Client;
}

let booted: ContainerExecutor | undefined;

afterEach(async () => {
  await booted?.close();
  booted = undefined;
});

/** Boot an executor and grant it a sealed (v3) session; answers the client half of its channel. */
async function bootSealed(): Promise<Sealed> {
  const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
  const renet = fakeRenet(OK);
  const calls: ExecuteOptions[] = [];
  const executor = await bootContainerExecutor(store, {
    execute(options: ExecuteOptions) {
      calls.push(options);
      return renet.executor.execute(options);
    },
  });
  booted = executor;
  const opened = await fetch(`${executor.baseUrl}${PROXY_ROUTES.session}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${OWNER_TOKEN}` },
  });
  const { sessionId, offer } = (await opened.json()) as {
    sessionId: string;
    offer: SignedSessionOffer;
  };
  const { blob, channel } = await sealToOfferWithChannel(offer);
  const granted = await fetch(`${executor.baseUrl}${PROXY_ROUTES.sessionCek(sessionId)}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(blob),
  });
  expect(granted.status).toBe(200);
  const claims = offerClaims(offer);
  return {
    executor,
    store,
    calls,
    sessionId,
    client: new ExecChannelClient(channel, {
      sessionId,
      orgId: claims.orgId,
      target: claims.target,
    }),
  };
}

interface Run {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  requestId: string;
}

const READ: Run = {
  pathKey: 'repo list',
  params: { machine: 'm1' },
  positionals: {},
  requestId: 'r-read',
};
const DELETE: Run = {
  pathKey: 'repo delete',
  params: { yes: true },
  positionals: { ref: 'shop' },
  requestId: 'r-delete',
};

/** The slice of `run`, carrying the step key its descriptor digest is keyed under (AP17). */
async function sliceOf(s: Sealed, run: Run): Promise<RunSlice> {
  const slice = withStepKey(await cutRunSlice(s.store, run));
  if (!slice) throw new Error('no slice');
  return slice;
}

async function descriptorOf(s: Sealed, run: Run): Promise<RunDescriptor> {
  const entry = getCommand(run.pathKey);
  if (!entry) throw new Error(`${run.pathKey} is not in the contract`);
  return describeRun(entry, run, stepKeyOfSlice(await sliceOf(s, run)));
}

function commandBody(run: Run): string {
  return JSON.stringify({ contractVersion: CLI_CONTRACT_VERSION, ...run });
}

/** Seal `run` for the command route. */
function sealCommand(
  client: Client,
  run: Run,
  approval?: SealedApproval,
  path: string = PROXY_ROUTES.command,
  slice?: RunSlice
) {
  return sealRequest(client, {
    method: 'POST',
    path,
    contentType: 'application/json',
    body: toBase64(new TextEncoder().encode(commandBody(run))),
    ...(approval ? { approval } : {}),
    ...(slice ? { slice } : {}),
  });
}

/** POST a sealed frame to the command route. */
function postFrame(
  s: Sealed,
  frame: ExecRequestFrame,
  headers: Record<string, string> = {}
): Promise<Response> {
  return fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${OWNER_TOKEN}`,
      'content-type': SEALED_REQUEST_CONTENT_TYPE,
      'x-config-session': s.sessionId,
      ...headers,
    },
    body: JSON.stringify(frame),
  });
}

/** Open a sealed answer: its status, and the body text. */
async function openAnswer(s: Sealed, n: number, response: Response) {
  expect(response.headers.get('content-type')).toBe(SEALED_RESPONSE_CONTENT_TYPE);
  if (!response.body) throw new Error('no body');
  const opened = await openResponseStream(s.client, n, response.body);
  return { status: opened.head.status, text: await new Response(opened.body).text() };
}

function resultOf(text: string): { kind: string; result: { success: boolean } } | undefined {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { kind: string; result: { success: boolean } })
    .find((line) => line.kind === 'result');
}

async function sealedRun(
  s: Sealed,
  run: Run,
  extra: Record<string, string> = {},
  approval?: SealedApproval
) {
  // A sealed session holds no key: every run carries its slice (PLAN-config-unlock-security E4).
  const slice = await sliceOf(s, run);
  const frame = await sealCommand(s.client, run, approval, PROXY_ROUTES.command, slice);
  const response = await postFrame(s, frame, {
    [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await descriptorOf(s, run)),
    ...extra,
  });
  return { frame, response, ...(await openAnswer(s, frame.n, response)) };
}

/** An approval of `run` as the account server would issue and attest it. */
async function approve(
  s: Sealed,
  run: Run,
  overrides: { bearer?: string; sessionId?: string } = {}
) {
  const { digest } = await descriptorOf(s, run);
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const attestation = await signApprovalAttestation(
    {
      challenge,
      userId: 'user-owner',
      orgId: 'org-1',
      sessionId: overrides.sessionId ?? s.sessionId,
      expiresAt: Date.now() + APPROVAL_ATTESTATION_TTL_MS,
    },
    overrides.bearer ?? OWNER_TOKEN
  );
  return { approval: { challenge, nonce }, attestation };
}

describe('a sealed session (box E7)', () => {
  it('opens a sealed command and seals its streamed answer', async () => {
    const s = await bootSealed();
    const { status, text } = await sealedRun(s, READ);
    expect(status).toBe(200);
    expect(resultOf(text)?.result.success).toBe(true);
    expect(s.calls).toHaveLength(1);
  });

  it('refuses a clear request on a sealed session without spending a counter', async () => {
    const s = await bootSealed();
    const clear = await fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${OWNER_TOKEN}`,
        'content-type': 'application/json',
        'x-config-session': s.sessionId,
      },
      body: commandBody(READ),
    });
    expect(clear.status).toBe(400);
    expect(await clear.json()).toMatchObject({ code: 'EXEC_CHANNEL_CLEAR_REFUSED' });
    expect(s.calls).toHaveLength(0);
    // The counter was not spent: request 1 still opens.
    const { frame, status } = await sealedRun(s, READ);
    expect(frame.n).toBe(1);
    expect(status).toBe(200);
  });

  it('refuses a replayed frame and a gap, in clear, before anything runs', async () => {
    const s = await bootSealed();
    const first = await sealedRun(s, READ);
    expect(first.status).toBe(200);
    const replay = await postFrame(s, first.frame, {
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await descriptorOf(s, READ)),
    });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toMatchObject({ code: 'EXEC_CHANNEL_REPLAY' });
    await sealCommand(s.client, READ); // request 2, never sent
    const third = await sealCommand(s.client, READ);
    const gap = await postFrame(s, third, {
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await descriptorOf(s, READ)),
    });
    expect(gap.status).toBe(400);
    expect(await gap.json()).toMatchObject({ code: 'EXEC_CHANNEL_GAP' });
    expect(s.calls).toHaveLength(1);
  });

  it('refuses a frame sealed for another route, with a sealed answer', async () => {
    const s = await bootSealed();
    const frame = await sealCommand(s.client, READ, undefined, PROXY_ROUTES.jobPoll('j-1'));
    const response = await postFrame(s, frame);
    const { status, text } = await openAnswer(s, frame.n, response);
    expect(status).toBe(403);
    expect(JSON.parse(text)).toMatchObject({ code: 'EXEC_CHANNEL_ROUTE_MISMATCH' });
    expect(s.calls).toHaveLength(0);
  });

  it('refuses a run whose descriptor does not match the sealed request', async () => {
    const s = await bootSealed();
    const lie = { ...(await descriptorOf(s, DELETE)), grand: false, preview: true };
    const frame = await sealCommand(
      s.client,
      DELETE,
      undefined,
      PROXY_ROUTES.command,
      await sliceOf(s, DELETE)
    );
    const response = await postFrame(s, frame, {
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(lie),
    });
    const { status, text } = await openAnswer(s, frame.n, response);
    expect(status).toBe(403);
    expect(JSON.parse(text)).toMatchObject({ code: 'EXEC_RUN_DESCRIPTOR_MISMATCH' });
    // A sealed run with no descriptor at all is refused the same way.
    const bare = await sealCommand(
      s.client,
      READ,
      undefined,
      PROXY_ROUTES.command,
      await sliceOf(s, READ)
    );
    const answer = await openAnswer(s, bare.n, await postFrame(s, bare));
    expect(answer.status).toBe(403);
    expect(s.calls).toHaveLength(0);
  });

  it('admits an approved run and refuses one swapped after the approval', async () => {
    const s = await bootSealed();
    const { approval, attestation } = await approve(s, DELETE);
    const swapped: Run = { ...DELETE, positionals: { ref: 'shop:other' } };
    const refused = await sealedRun(
      s,
      swapped,
      { [APPROVAL_ATTESTATION_HEADER]: attestation },
      approval
    );
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.text)).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
    expect(s.calls).toHaveLength(0);

    const fresh = await approve(s, DELETE);
    const admitted = await sealedRun(
      s,
      DELETE,
      { [APPROVAL_ATTESTATION_HEADER]: fresh.attestation },
      fresh.approval
    );
    expect(admitted.status).toBe(200);
    expect(resultOf(admitted.text)?.result.success).toBe(true);
  });

  it('refuses an approval with no attestation, and an attestation for another session', async () => {
    const s = await bootSealed();
    const { approval } = await approve(s, DELETE);
    const unattested = await sealedRun(s, DELETE, {}, approval);
    expect(unattested.status).toBe(403);
    expect(JSON.parse(unattested.text)).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
    const other = await approve(s, DELETE, { sessionId: 'another-session' });
    const misbound = await sealedRun(
      s,
      DELETE,
      { [APPROVAL_ATTESTATION_HEADER]: other.attestation },
      other.approval
    );
    expect(misbound.status).toBe(403);
    expect(JSON.parse(misbound.text)).toMatchObject({ code: 'EXEC_APPROVAL_ATTESTATION_INVALID' });
    expect(s.calls).toHaveLength(0);
  });

  it('serves a sealed GET from its header frame and the sealed query', async () => {
    const s = await bootSealed();
    const frame = await sealRequest(s.client, {
      method: 'GET',
      path: `${PROXY_ROUTES.jobPoll('job-unknown')}?machine=m1&sinceLine=0`,
    });
    const response = await fetch(`${s.executor.baseUrl}${PROXY_ROUTES.jobPoll('job-unknown')}`, {
      headers: {
        authorization: `Bearer ${OWNER_TOKEN}`,
        'x-config-session': s.sessionId,
        [SEALED_REQUEST_HEADER]: encodeFrameHeader(frame),
      },
    });
    const { status, text } = await openAnswer(s, frame.n, response);
    // The clear URL named no machine; the sealed query did, so the route got past its machine check.
    expect(text).not.toContain('"machine" query parameter is required');
    expect(status).toBe(400);
    expect(text).toContain('job id');
  });

  it('never hands a sealed session key to a clear request that names no session', async () => {
    const s = await bootSealed();
    const clear = await fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
      body: commandBody(READ),
    });
    expect(clear.status).not.toBe(200);
    expect(await clear.text()).toContain('names no config session');
    expect(s.calls).toHaveLength(0);
  });

  it('refuses a sealed frame naming a session the executor does not hold', async () => {
    const s = await bootSealed();
    const frame = await sealCommand(s.client, READ);
    const response = await postFrame(s, frame, { 'x-config-session': 'unknown-session' });
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'EXECUTOR_SESSION_UNKNOWN' });
  });
});
