/**
 * Box E12 end to end (PLAN-config-unlock-security Design E4): a sealed command that carries a config
 * slice runs on that slice, and its config change comes back on the sealed result line as write
 * intents instead of a push. Control: the same command without a slice pushes through the session
 * key as before.
 *
 * The real serve app runs over real HTTP with a sealed (v3) session; the account server and renet
 * are fakes.
 */

import { readFileSync } from 'node:fs';
import { CLI_CONTRACT_VERSION, getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  describeRun,
  ExecChannelClient,
  encodeRunDescriptor,
  openResponseStream,
  RUN_DESCRIPTOR_HEADER,
  type RunSlice,
  SEALED_REQUEST_CONTENT_TYPE,
  type SignedSessionOffer,
  sealRequest,
  toBase64,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

/** What the running command reads as the request's `sealed` mark. */
const sealedMarks = vi.hoisted((): (boolean | undefined)[] => []);

// `machine add` scans the new machine's host keys over SSH; the fake machine at 10.2.2.2 does not exist, so the scan is faked rather than left to dial out.
vi.mock('../../../utils/host-keys.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/host-keys.js')>()),
  scanHostKeys: async () => {
    const { currentRequestContext } = await import('../../core/request-context.js');
    sealedMarks.push(currentRequestContext()?.sealed);
    return '10.2.2.2 ssh-ed25519 AAAAFAKE';
  },
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-sliced-run-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  // `machine add` writes ~/.ssh/config_rediacc through getSSHHome(), which reads HOME.
  process.env.HOME = scratch;
  process.env.USERPROFILE = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { offerClaims, sealToOfferWithChannel } from './grant-fixture.js';
import { cutRunSlice, type RunRequest } from './slice-fixture.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  descriptorKeyOf,
  fakeRenet,
  OPEN_POLICY,
  OWNER_TOKEN,
  withStepKey,
} from './writeback-harness.js';

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000ca',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {},
    },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

let booted: ContainerExecutor | undefined;

afterEach(async () => {
  await booted?.close();
  booted = undefined;
});

async function bootSealed() {
  const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
  const executor = await bootContainerExecutor(store, fakeRenet().executor);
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
  const client = new ExecChannelClient(channel, {
    sessionId,
    orgId: claims.orgId,
    target: claims.target,
  });
  return { executor, store, sessionId, client };
}

type Booted = Awaited<ReturnType<typeof bootSealed>>;

interface ResultLine {
  kind: string;
  result: { success: boolean; error?: string };
  configIntents?: unknown;
}

async function sealedRun(s: Booted, run: RunRequest & { requestId: string }, cut?: RunSlice) {
  // AP17: the slice carries the step key the run's descriptor digest is keyed under.
  const slice = withStepKey(cut);
  const entry = getCommand(run.pathKey);
  if (!entry) throw new Error(`${run.pathKey} is not in the contract`);
  const frame = await sealRequest(s.client, {
    method: 'POST',
    path: PROXY_ROUTES.command,
    contentType: 'application/json',
    body: toBase64(
      new TextEncoder().encode(JSON.stringify({ contractVersion: CLI_CONTRACT_VERSION, ...run }))
    ),
    ...(slice ? { slice } : {}),
  });
  const response = await fetch(`${s.executor.baseUrl}${PROXY_ROUTES.command}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${OWNER_TOKEN}`,
      'content-type': SEALED_REQUEST_CONTENT_TYPE,
      'x-config-session': s.sessionId,
      [RUN_DESCRIPTOR_HEADER]: encodeRunDescriptor(
        await describeRun(entry, run, descriptorKeyOf(slice))
      ),
    },
    body: JSON.stringify(frame),
  });
  if (!response.body) throw new Error('no body');
  const opened = await openResponseStream(s.client, frame.n, response.body);
  const text = await new Response(opened.body).text();
  const result = text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ResultLine)
    .find((line) => line.kind === 'result');
  return { status: opened.head.status, text, result };
}

const ADD: RunRequest & { requestId: string } = {
  pathKey: 'machine add',
  params: { ip: '10.2.2.2', user: 'root' },
  positionals: { name: 'm2' },
  requestId: 'r-add',
};

describe('a sealed run on a config slice (E12)', () => {
  it('returns its config change as write intents on the result line and pushes nothing', async () => {
    const s = await bootSealed();
    const slice = await cutRunSlice(s.store, ADD);
    const run = await sealedRun(s, ADD, slice);
    expect(run.status).toBe(200);
    expect(run.result?.result.success).toBe(true);
    // The command can tell that its values came sealed (`machine add --password` takes them only then).
    expect(sealedMarks).toEqual([true]);
    const intents = run.result?.configIntents as {
      configId: string;
      baseVersion: number;
      intents: { op: string; pointer: string; value?: { ip?: string } }[];
    };
    expect(intents.baseVersion).toBe(1);
    expect(intents.intents).toEqual([
      expect.objectContaining({ op: 'set', pointer: '/machines/m2' }),
    ]);
    expect(intents.intents[0]?.value?.ip).toBe('10.2.2.2');
    // Hermetic: the SSH config entry lands in the scratch HOME, never the developer's ~/.ssh.
    expect(process.env.HOME).toContain('rdc-sliced-run-');
    expect(readFileSync(`${process.env.HOME}/.ssh/config_rediacc`, 'utf8')).toContain(
      'Host rediacc--m2'
    );
    expect(s.store.puts).toHaveLength(0);
    expect((await s.store.current()).resources?.machines?.m2).toBeUndefined();
  });

  it('refuses a run without a slice on a sealed session: the session holds no key, nothing is pushed', async () => {
    const s = await bootSealed();
    const run = await sealedRun(s, ADD);
    // AP17: a slice carries the step key the run's descriptor digest is checked under, so a run without one is
    // refused at the descriptor check, ahead of the slice requirement.
    expect(run.status).toBe(403);
    expect(run.text).toMatch(/EXEC_RUN_DESCRIPTOR_MISMATCH/);
    expect(s.store.puts).toHaveLength(0);
    expect((await s.store.current()).resources?.machines?.m2).toBeUndefined();
  });

  it('refuses a slice that does not carry a resource the request names, naming the pointer', async () => {
    const s = await bootSealed();
    const status: RunRequest & { requestId: string } = {
      pathKey: 'machine status',
      params: {},
      positionals: { name: 'm1' },
      requestId: 'r-status',
    };
    const slice = await cutRunSlice(s.store, status, { pointers: ['/ssh/privateKey'] });
    const run = await sealedRun(s, status, slice);
    expect(run.status).toBe(400);
    expect(run.text).toMatch(/EXEC_SLICE_MISSING_LEAF/);
    expect(run.text).toContain('/machines/m1');
  });

  it('runs a request naming a resource the config lacks, named absent: the command reports it in its own words', async () => {
    const s = await bootSealed();
    const status: RunRequest & { requestId: string } = {
      pathKey: 'machine status',
      params: {},
      positionals: { name: 'ghost' },
      requestId: 'r-ghost',
    };
    const slice = await cutRunSlice(s.store, status);
    expect(slice.absent).toEqual(['/machines/ghost']);
    const run = await sealedRun(s, status, slice);
    expect(run.text).not.toMatch(/EXEC_SLICE_MISSING_LEAF|EXEC_SLICE_REQUIRED|integrity/);
    expect(run.result?.result.success).toBe(false);
  });

  it('refuses an expired slice and runs nothing', async () => {
    const s = await bootSealed();
    const slice = await cutRunSlice(s.store, ADD, { expiresAt: Date.now() - 1 });
    const run = await sealedRun(s, ADD, slice);
    expect(run.status).toBeGreaterThanOrEqual(400);
    expect(run.text).toMatch(/expired/);
    expect(s.store.puts).toHaveLength(0);
  });
});
