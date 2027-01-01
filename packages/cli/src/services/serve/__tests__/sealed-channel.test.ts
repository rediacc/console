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
  RUN_ADMISSION_HEADER,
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
  signRunAdmission,
  stepKeyOfSlice,
  toBase64,
  toBase64Url,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

const seen = vi.hoisted(() => ({
  /** The approval of each run that reached the dispatch. */
  dispatched: [] as { pathKey: string; approved: boolean }[],
  /** Answer the dispatch here, so that no command of a case below does its work. */
  answered: false,
  /** What each run that passed or failed the check of its descriptor counted as. */
  checked: [] as { approved: boolean; admittedBy?: string }[],
}));
vi.mock('../sealed-channel.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sealed-channel.js')>();
  return {
    ...real,
    refuseUnboundSealedRun: async (...args: Parameters<typeof real.refuseUnboundSealedRun>) => {
      const refusal = await real.refuseUnboundSealedRun(...args);
      const { approved, admittedBy } = real.proofOf(args[0].req.raw);
      seen.checked.push({ approved, ...(admittedBy ? { admittedBy } : {}) });
      return refusal;
    },
  };
});
vi.mock('../command-dispatch.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../command-dispatch.js')>();
  return {
    ...real,
    dispatchCommand: (args: Parameters<typeof real.dispatchCommand>[0]) => {
      const { entry, proof } = args.prepared;
      seen.dispatched.push({ pathKey: entry.pathKey, approved: proof?.approved === true });
      if (!seen.answered) return real.dispatchCommand(args);
      const result = { success: true, exitCode: 0, durationMs: 1 };
      return Promise.resolve({ result, stdout: '', stderr: '' });
    },
  };
});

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
  ACCOUNT_TOKEN,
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
              // It has a key, so a run makes none, and has nothing to be saved by the page.
              sshPrivateKey: 'KEY OF SHOP',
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
  seen.dispatched.length = 0;
  seen.answered = false;
  await booted?.close();
  booted = undefined;
});

/** Boot an executor and grant it a sealed (v3) session; answers the client half of its channel. */
async function bootSealed(policy: typeof OPEN_POLICY | null = OPEN_POLICY): Promise<Sealed> {
  const store = await createFakeConfigStore(storedConfig(), policy ?? undefined);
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

/** POST a sealed frame to the command route, as the account server relays it. */
function postFrame(
  s: Sealed,
  frame: ExecRequestFrame,
  headers: Record<string, string> = {}
): Promise<Response> {
  return fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${ACCOUNT_TOKEN}`,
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
  approval?: SealedApproval,
  said: Partial<RunDescriptor> = {}
) {
  // A sealed session holds no key: every run carries its slice (PLAN-config-unlock-security E4).
  const slice = await sliceOf(s, run);
  const frame = await sealCommand(s.client, run, approval, PROXY_ROUTES.command, slice);
  const response = await postFrame(s, frame, {
    [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor({ ...(await descriptorOf(s, run)), ...said }),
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
    overrides.bearer ?? ACCOUNT_TOKEN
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

  it('refuses a run whose descriptor names the digest of another one, which the account service has let in', async () => {
    const s = await bootSealed();
    const other: Run = { ...READ, pathKey: 'repo list', params: { machine: 'm1' } };
    const { digest } = await descriptorOf(s, { ...other, params: {} });
    const { status, text } = await sealedRun(s, other, {}, undefined, { digest });
    expect(status).toBe(403);
    expect(JSON.parse(text)).toMatchObject({ code: 'EXEC_RUN_DESCRIPTOR_MISMATCH' });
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

  describe('of a change to an original, where the organization has no policy', () => {
    // The table asks a click of it, so the page names the passkey by itself: more than the rule may always be named.
    const UP: Run = {
      ...{ pathKey: 'repo up', params: {}, positionals: { ref: 'shop' } },
      requestId: 'r-up',
    };
    const NAMED = { tier: 'tap' } as const;
    const tapped = async (s: Sealed, run: Run, by = run) => {
      const { approval, attestation } = await approve(s, by);
      return sealedRun(s, run, { [APPROVAL_ATTESTATION_HEADER]: attestation }, approval, NAMED);
    };
    const upsOf = (s: Sealed) =>
      s.calls.filter(({ functionName }) => functionName === 'repository_up').length;

    it('runs it with the passkey, once for each touch', async () => {
      const s = await bootSealed(null);
      const { status, text } = await tapped(s, UP);
      expect({ status, success: resultOf(text)?.result.success }).toEqual({
        status: 200,
        success: true,
      });
      expect(upsOf(s)).toBe(1);
      const again = await sealedRun(s, { ...UP, requestId: 'r-up-2' });
      expect(again.status).toBe(403);
      expect(upsOf(s)).toBe(1);
    });

    it('refuses it without one, and says what helps', async () => {
      const s = await bootSealed(null);
      const { status, text } = await sealedRun(s, UP);
      expect(status).toBe(403);
      expect(JSON.parse(text)).toMatchObject({
        code: 'PASSKEY_REQUIRED',
        reason: 'original',
        error: expect.stringContaining('need your passkey'),
      });
      expect(upsOf(s)).toBe(0);
    });

    it.each([
      ['repo up', { all: true, machine: 'm1' }, {}],
      ['repo down', { all: true, machine: 'm1', yes: true }, {}],
      ['repo delete', { now: true }, { ref: 'shop' }],
    ])('holds %s %j to the same rule', async (pathKey, params, positionals) => {
      const run: Run = { pathKey, params, positionals, requestId: 'r-all' };
      const s = await bootSealed(null);
      const refused = await sealedRun(s, run);
      expect(refused.status).toBe(403);
      expect(s.calls).toHaveLength(0);
      expect((await tapped(s, run)).status).toBe(200);
      expect(s.calls.length).toBeGreaterThan(0);
    });

    it('refuses the passkey of another command', async () => {
      const s = await bootSealed(null);
      const { status, text } = await tapped(s, UP, { ...UP, params: { force: true } });
      expect(status).toBe(403);
      expect(JSON.parse(text)).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
      expect(upsOf(s)).toBe(0);
    });

    it('refuses it with the passkey where a policy keeps the originals', async () => {
      const s = await bootSealed({
        version: 1,
        defaults: { commands: { allow: ['*'] }, allowGrandRepos: false },
      });
      const { status, text } = await tapped(s, UP);
      expect(status).toBe(403);
      expect(JSON.parse(text)).toMatchObject({ code: 'GRAND_REPO_DENIED' });
      expect(upsOf(s)).toBe(0);
    });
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

/** The runs that rely on the word about an approval, one for each place that reads it. */
const RELYING: [string, Run][] = [
  [
    'an original deleted at once',
    { ...DELETE, params: { yes: true, now: true }, requestId: 'r-delete-now' },
  ],
  [
    'the key of a backup store set',
    {
      pathKey: 'backup store key set',
      params: { 'key-id': 'AKIDEXAMPLE', secret: 'secret-1' },
      positionals: { store: 'store-7' },
      requestId: 'r-key-set',
    },
  ],
  [
    'the key of a backup store removed',
    {
      pathKey: 'backup store key remove',
      params: {},
      positionals: { store: 'store-7' },
      requestId: 'r-key-remove',
    },
  ],
  [
    'a machine added with a password',
    {
      pathKey: 'machine add',
      params: {
        ip: '8.8.8.8',
        user: 'root',
        password: 'pw-1',
        'host-key': `SHA256:${'A'.repeat(43)}`,
      },
      positionals: { name: 'm2' },
      requestId: 'r-machine-add',
    },
  ],
  [
    'a template with secret values',
    {
      pathKey: 'blueprint install',
      params: { machine: 'm1', repo: 'blog' },
      positionals: { app: 'wordpress' },
      requestId: 'r-blueprint',
    },
  ],
];

/** The headers of a caller with a token of its own. */
const OWN = { authorization: `Bearer ${OWNER_TOKEN}` };

describe('the word of the account server about an approval', () => {
  it.each(RELYING)('counts from the account server alone: %s', async (_what, run) => {
    seen.answered = true;
    const s = await bootSealed();
    // Signed under the caller's own token, for exactly this run and session.
    const own = await approve(s, run, { bearer: OWNER_TOKEN });
    const refused = await sealedRun(
      s,
      run,
      { ...OWN, [APPROVAL_ATTESTATION_HEADER]: own.attestation },
      own.approval
    );
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.text)).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
    expect(seen.dispatched).toEqual([]);
    expect(s.calls).toHaveLength(0);

    const given = await approve(s, run);
    const admitted = await sealedRun(
      s,
      run,
      { [APPROVAL_ATTESTATION_HEADER]: given.attestation },
      given.approval
    );
    expect(admitted.status).toBe(200);
    expect(resultOf(admitted.text)?.result.success).toBe(true);
    expect(seen.dispatched).toEqual([{ pathKey: run.pathKey, approved: true }]);
  });

  it.each([
    ['a sealed approval alone', { header: false, sealed: true }],
    ['the header alone', { header: true, sealed: false }],
  ])('refuses the run of any other caller that brings %s', async (_what, brings) => {
    const s = await bootSealed();
    const own = await approve(s, READ, { bearer: OWNER_TOKEN });
    const refused = await sealedRun(
      s,
      READ,
      { ...OWN, ...(brings.header ? { [APPROVAL_ATTESTATION_HEADER]: own.attestation } : {}) },
      brings.sealed ? own.approval : undefined
    );
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.text)).toMatchObject({
      error: 'Only the account server says that a run was approved.',
      code: 'EXEC_APPROVAL_UNBOUND',
    });
    expect(seen.dispatched).toEqual([]);
  });

  it('refuses the header on a clear run of any other caller', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    booted = await bootContainerExecutor(store, fakeRenet(OK).executor);
    const answer = await fetch(`${booted.baseUrl}${PROXY_ROUTES.command}`, {
      method: 'POST',
      headers: {
        ...OWN,
        'content-type': 'application/json',
        [APPROVAL_ATTESTATION_HEADER]: 'a-word',
      },
      body: commandBody(READ),
    });
    expect(answer.status).toBe(403);
    expect(await answer.json()).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
    expect(seen.dispatched).toEqual([]);
  });

  it('admits no other command than the one it was given for', async () => {
    const s = await bootSealed();
    const { approval, attestation } = await approve(s, DELETE);
    const refused = await sealedRun(
      s,
      {
        pathKey: 'repo policy set',
        params: { egress: 'open' },
        positionals: { ref: 'shop' },
        requestId: 'r-policy',
      },
      { [APPROVAL_ATTESTATION_HEADER]: attestation },
      approval
    );
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.text)).toMatchObject({ code: 'EXEC_APPROVAL_UNBOUND' });
    expect(seen.dispatched).toEqual([]);
  });

  it('leaves a run without an approval as it was for any other caller', async () => {
    const s = await bootSealed();
    const { status, text } = await sealedRun(s, READ, OWN);
    expect(status).toBe(200);
    expect(resultOf(text)?.result.success).toBe(true);
    expect(seen.dispatched).toEqual([{ pathKey: 'repo list', approved: false }]);
  });
});

describe('how the account server let in a run of a whole server', () => {
  const PRUNE: Run = {
    pathKey: 'machine prune',
    params: { yes: true },
    positionals: { name: 'm1' },
    requestId: 'r-prune',
  };
  beforeEach(() => {
    seen.answered = true;
  });

  /** The word for `run`, as the account server signs it. */
  async function admit(s: Sealed, run: Run, by: 'recipe' | 'window', bearer = ACCOUNT_TOKEN) {
    const { digest } = await descriptorOf(s, run);
    const who = { userId: 'user-owner', orgId: 'org-1', sessionId: s.sessionId };
    const expiresAt = Date.now() + APPROVAL_ATTESTATION_TTL_MS;
    return {
      [RUN_ADMISSION_HEADER]: await signRunAdmission({ ...who, digest, by, expiresAt }, bearer),
    };
  }
  const refusedWith = ({ status, text }: { status: number; text: string }, code: string) => {
    expect(status).toBe(403);
    expect(JSON.parse(text)).toMatchObject({ code });
    expect(seen.dispatched).toEqual([]);
  };

  it.each(['recipe', 'window'] as const)('goes on with the word %s', async (by) => {
    const s = await bootSealed();
    const { status } = await sealedRun(s, PRUNE, await admit(s, PRUNE, by));
    expect(status).toBe(200);
    // It is no passkey for this run, and a command that asks for one still does.
    expect(seen.dispatched).toEqual([{ pathKey: PRUNE.pathKey, approved: false }]);
  });

  it('goes on with a passkey', async () => {
    const s = await bootSealed();
    const { approval, attestation } = await approve(s, PRUNE);
    const word = { [APPROVAL_ATTESTATION_HEADER]: attestation };
    expect((await sealedRun(s, PRUNE, word, approval)).status).toBe(200);
    expect(seen.dispatched).toEqual([{ pathKey: PRUNE.pathKey, approved: true }]);
  });

  it('is refused without a word, and its preview is not', async () => {
    const s = await bootSealed();
    refusedWith(await sealedRun(s, PRUNE), 'PASSKEY_REQUIRED');
    const preview = { ...PRUNE, params: { 'dry-run': true }, requestId: 'r-preview' };
    expect((await sealedRun(s, preview)).status).toBe(200);
  });

  it('is refused with a word for another run, and with one that another token signed', async () => {
    const s = await bootSealed();
    const other = await admit(s, { ...PRUNE, positionals: { name: 'm2' } }, 'window');
    refusedWith(await sealedRun(s, PRUNE, other), 'EXEC_RUN_ADMISSION_INVALID');
    const own = await admit(s, PRUNE, 'window', OWNER_TOKEN);
    refusedWith(await sealedRun(s, PRUNE, own), 'EXEC_RUN_ADMISSION_INVALID');
    refusedWith(await sealedRun(s, PRUNE, { ...OWN, ...own }), 'EXEC_APPROVAL_UNBOUND');
  });

  /** The word is for `PRUNE` and the clear descriptor names it; what is sealed is a prune of another machine. */
  it.each(['passkey', 'recipe', 'window'] as const)(
    'is refused when the word %s and the descriptor are for another run than the sealed one',
    async (by) => {
      const s = await bootSealed();
      const sealed = { ...PRUNE, positionals: { name: 'm2' } };
      const given = by === 'passkey' ? await approve(s, PRUNE) : undefined;
      const word =
        by === 'passkey'
          ? { [APPROVAL_ATTESTATION_HEADER]: given?.attestation ?? '' }
          : await admit(s, PRUNE, by);
      const named = {
        [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await descriptorOf(s, PRUNE)),
      };
      seen.checked.length = 0;
      refusedWith(
        await sealedRun(s, sealed, { ...word, ...named }, given?.approval),
        'EXEC_RUN_DESCRIPTOR_MISMATCH'
      );
      expect(seen.checked).toEqual([{ approved: false }]);
      // Control: the same word and descriptor with the run that they are for.
      const { status } = await sealedRun(s, PRUNE, { ...word, ...named }, given?.approval);
      expect(status).toBe(200);
      expect(seen.checked[1]).toEqual({ approved: by === 'passkey', admittedBy: by });
    }
  );

  it('is refused with both words', async () => {
    const s = await bootSealed();
    const { approval, attestation } = await approve(s, PRUNE);
    const both = {
      ...(await admit(s, PRUNE, 'window')),
      [APPROVAL_ATTESTATION_HEADER]: attestation,
    };
    refusedWith(await sealedRun(s, PRUNE, both, approval), 'EXEC_RUN_ADMISSION_INVALID');
  });

  it('is refused when the frame comes a second time', async () => {
    const s = await bootSealed();
    const word = await admit(s, PRUNE, 'window');
    const { frame } = await sealedRun(s, PRUNE, word);
    const again = await postFrame(s, frame, {
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await descriptorOf(s, PRUNE)),
      ...word,
    });
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ code: 'EXEC_CHANNEL_REPLAY' });
    expect(seen.dispatched).toHaveLength(1);
  });

  it('is refused in clear, from the account server too', async () => {
    const s = await bootSealed();
    const word = await admit(s, PRUNE, 'window');
    const inClear = async (headers: Record<string, string>) => {
      const answer = await fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${ACCOUNT_TOKEN}`,
          'content-type': 'application/json',
          ...headers,
        },
        body: commandBody(PRUNE),
      });
      return { status: answer.status, text: await answer.text() };
    };
    refusedWith(await inClear({ ...OWN, ...word }), 'EXEC_APPROVAL_UNBOUND');
    // Here a run in clear has no config to run on; approval-watch.test.ts has the one that would.
    for (const headers of [{}, word]) expect((await inClear(headers)).status).toBe(404);
    expect(seen.dispatched).toEqual([]);
  });
});
