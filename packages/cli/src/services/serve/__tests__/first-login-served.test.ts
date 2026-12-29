/**
 * `machine add` with a password at the real executor, over HTTP and its sealed channel: the login runs
 * only for a sealed request whose approval was given for this very machine, address, user and
 * fingerprint. The login itself is replaced; the account server is a fake.
 */
import type { ContractCommand, ContractOption } from '@rediacc/shared/cli-contract';
import { CLI_CONTRACT_VERSION, getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  APPROVAL_ATTESTATION_HEADER,
  approvalChallenge,
  describeRun,
  ExecChannelClient,
  encodeRunDescriptor,
  newApprovalNonce,
  openResponseStream,
  RUN_DESCRIPTOR_HEADER,
  SEALED_REQUEST_CONTENT_TYPE,
  type SignedSessionOffer,
  sealRequest,
  signApprovalAttestation,
  toBase64,
  toBase64Url,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ logins: [] as { input: unknown; password: string }[] }));

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../machine/add-with-password.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../machine/add-with-password.js')>()),
  addMachineWithPassword: async (
    input: unknown,
    deps: { takePassword: () => Promise<string> }
  ): Promise<object> => {
    h.logins.push({ input, password: await deps.takePassword() });
    return { name: 'm2', keyInstalled: true };
  },
}));
// The two options as the generator writes them, so this test does not wait for the generated contract.
vi.mock('@rediacc/shared/cli-contract', async (importOriginal) => {
  const real = await importOriginal<typeof import('@rediacc/shared/cli-contract')>();
  const option = (long: string, extra: Partial<ContractOption>): ContractOption => ({
    flags: `--${long} <value>`,
    long,
    valueTaking: true,
    variadic: false,
    mandatory: false,
    defaultValue: null,
    tier: 'common',
    descriptionKey: null,
    label: long,
    ...extra,
  });
  const added = [
    option('password', { sensitive: true }),
    option('host-key', { display: 'readable' }),
  ];
  const withFirstLogin = (entry: ContractCommand): ContractCommand => ({
    ...entry,
    options: [...entry.options.filter((o) => !added.some((a) => a.long === o.long)), ...added],
  });
  return {
    ...real,
    getCommand: (pathKey: string) => {
      const entry = real.getCommand(pathKey);
      return entry && pathKey === 'machine add' ? withFirstLogin(entry) : entry;
    },
  };
});

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-first-login-served-`);
  for (const name of [
    'XDG_CONFIG_HOME',
    'XDG_STATE_HOME',
    'XDG_CACHE_HOME',
    'HOME',
    'USERPROFILE',
  ]) {
    process.env[name] = scratch;
  }
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { judgeApproval } from '../ai-approval.js';
import { type ApprovalRequest } from '../ai-route-types.js';
import { offerClaims, sealToOfferWithChannel } from './grant-fixture.js';
import { cutRunSlice } from './slice-fixture.js';
import {
  ACCOUNT_TOKEN,
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  descriptorKeyOf,
  fakeRenet,
  OPEN_POLICY,
  OWNER_TOKEN,
  withStepKey,
} from './writeback-harness.js';

const PASSWORD = 'pw-5d20e6b1';
const PIN = `SHA256:${'A'.repeat(43)}`;
const RUN = {
  pathKey: 'machine add',
  params: { ip: '8.8.8.8', user: 'root', password: PASSWORD, 'host-key': PIN },
  positionals: { name: 'm2' },
  requestId: 'r-first-login',
};
type Run = typeof RUN;

const config = () =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000ca',
    version: 1,
    credentials: { ssh: { privateKey: generateSSHKeyPair().privateKey } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    encryption: { mode: 'plaintext' },
  }) as unknown as RdcConfig;

let booted: ContainerExecutor | undefined;
beforeEach(() => {
  h.logins.length = 0;
});
afterEach(async () => {
  await booted?.close();
  booted = undefined;
});

async function boot() {
  const store = await createFakeConfigStore(config(), OPEN_POLICY);
  const executor = await bootContainerExecutor(store, fakeRenet().executor);
  booted = executor;
  const authorization = `Bearer ${OWNER_TOKEN}`;
  const opened = await fetch(`${executor.baseUrl}${PROXY_ROUTES.session}`, {
    method: 'POST',
    headers: { authorization },
  });
  const { sessionId, offer } = (await opened.json()) as {
    sessionId: string;
    offer: SignedSessionOffer;
  };
  const { blob, channel } = await sealToOfferWithChannel(offer);
  await fetch(`${executor.baseUrl}${PROXY_ROUTES.sessionCek(sessionId)}`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify(blob),
  });
  const claims = offerClaims(offer);
  const context = { sessionId, orgId: claims.orgId, target: claims.target };
  return {
    store,
    sessionId,
    url: executor.baseUrl,
    client: new ExecChannelClient(channel, context),
  };
}

/** Send `run` sealed; with `tapFor`, beside an approval a person gave for that run. */
async function send(run: Run, tapFor?: Run): Promise<string> {
  const s = await boot();
  const slice = withStepKey(await cutRunSlice(s.store, run));
  const key = descriptorKeyOf(slice);
  const entry = getCommand(run.pathKey) as ContractCommand;
  let approval: { challenge: string; nonce: string } | undefined;
  let attestation: string | undefined;
  if (tapFor) {
    const nonce = newApprovalNonce();
    const { digest } = await describeRun(entry, tapFor, key);
    approval = { nonce, challenge: toBase64Url(await approvalChallenge(digest, nonce)) };
    attestation = await signApprovalAttestation(
      {
        challenge: approval.challenge,
        userId: 'user-owner',
        orgId: 'org-1',
        sessionId: s.sessionId,
        expiresAt: Date.now() + 60_000,
      },
      ACCOUNT_TOKEN
    );
  }
  const body = JSON.stringify({ contractVersion: CLI_CONTRACT_VERSION, ...run });
  const frame = await sealRequest(s.client, {
    method: 'POST',
    path: PROXY_ROUTES.command,
    contentType: 'application/json',
    body: toBase64(new TextEncoder().encode(body)),
    ...(slice ? { slice } : {}),
    ...(approval ? { approval } : {}),
  });
  const response = await fetch(`${s.url}${PROXY_ROUTES.command}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${ACCOUNT_TOKEN}`,
      'content-type': SEALED_REQUEST_CONTENT_TYPE,
      'x-config-session': s.sessionId,
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(await describeRun(entry, run, key)),
      ...(attestation ? { [APPROVAL_ATTESTATION_HEADER]: attestation } : {}),
    },
    body: JSON.stringify(frame),
  });
  if (!response.body) throw new Error('no body');
  const answer = await openResponseStream(s.client, frame.n, response.body);
  return new Response(answer.body).text();
}

describe('a sealed machine add with a password', () => {
  it('without an approval: refused by the executor, and no login', async () => {
    const answer = await send(RUN);
    expect(answer).toContain('needs an approval');
    expect(answer).not.toContain(PASSWORD);
    expect(h.logins).toEqual([]);
  });

  it('with the approval of this very run: one login', async () => {
    const answer = await send(RUN, RUN);
    expect(h.logins).toEqual([
      {
        input: {
          name: 'm2',
          ip: '8.8.8.8',
          connectTo: '8.8.8.8',
          user: 'root',
          port: 22,
          hostKey: PIN,
        },
        password: PASSWORD,
      },
    ]);
    expect(answer).not.toContain(PASSWORD);
  });

  it.each<[string, Run]>([
    ['machine', { ...RUN, positionals: { name: 'm3' } }],
    ['address', { ...RUN, params: { ...RUN.params, ip: '9.9.9.9' } }],
    ['user', { ...RUN, params: { ...RUN.params, user: 'admin' } }],
    ['fingerprint', { ...RUN, params: { ...RUN.params, 'host-key': `SHA256:${'B'.repeat(43)}` } }],
  ])('with an approval for another %s: refused, and no login', async (_name, approved) => {
    const answer = await send(RUN, approved);
    expect(answer).toContain('EXEC_APPROVAL_UNBOUND');
    expect(h.logins).toEqual([]);
  });
});

describe('the same command on a form of the AI', () => {
  const judge = (params: Record<string, unknown>, stepUpMethod: ApprovalRequest['stepUpMethod']) =>
    judgeApproval(
      {
        conversationId: 'c',
        toolCallId: 't',
        approvalToken: 'a',
        decision: 'approve',
        command: { pathKey: 'machine add', params, positionals: { name: 'm2' } },
        stepUpMethod,
      } as ApprovalRequest,
      config()
    );

  it('with a password it needs a step-up', async () => {
    expect(await judge(RUN.params, null)).toMatchObject({
      refusal: { error: expect.stringContaining('logs in to a new machine with a password') },
    });
    expect(await judge(RUN.params, 'passkey')).not.toHaveProperty('refusal');
  });

  it('control: without one it needs none', async () => {
    expect(await judge({ ip: '8.8.8.8', user: 'root' }, null)).not.toHaveProperty('refusal');
  });
});
