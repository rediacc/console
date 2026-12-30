/**
 * PLAN-config-unlock-security Design E4: a `--proxy` run at a container executor whose session
 * holds no key. Each sealed command carries the run's slice and its tail key; a `config-intents`
 * line is saved and answered on the same session before the run goes on; the result line's and a
 * poll's write intents are saved; a change that could not be saved fails the run.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  type CekHandoffBlob,
  deriveRunResultScopeKey,
  deriveRunTailScopeKey,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  exportAesKey,
  generateCek,
  generateConfigKey,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetAgentEnvironment } from '../../../utils/agent-environment.js';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';
import { createProxySlicer, type ProxySlicer } from '../proxy-slice.js';
import { type FakeStore, fakeStore, intentsFor, REPO_UP } from './proxy-slice-fixture.js';
import { type OpenedRequest, sealedExecutorFake } from './sealed-executor-fake.js';

// On a hosted runner nothing above the test is an agent. Here the terminal of an AI session is, which hid that the answer is kept from the first question on.
vi.mock('../../../utils/process-ancestry.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/process-ancestry.js')>()),
  isAgentByAncestry: () => false,
}));

type Mode = 'plain' | 'flush' | 'result-intents' | 'handed-back';

const SET_MAIL = [{ op: 'set', pointer: '/repositories/mail', value: { repositoryGuid: 'g1' } }];
const OUTSIDE = [{ op: 'set', pointer: '/machines/dev', value: { ip: '6.6.6.6' } }];

function line(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value)}\n`);
}

const RESULT = {
  kind: 'result',
  result: { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' },
  stdout: 'ok',
};

interface Executor {
  fetchImpl: typeof fetch;
  /** Every sealed request opened, in order. */
  opened: OpenedRequest[];
  /** What happened, in order: the flush, its answer, the machine call, the result. */
  log: string[];
}

async function fakeExecutor(
  mode: Mode,
  intents: { flush?: unknown; result?: unknown; poll?: unknown }
): Promise<Executor> {
  const identity = await loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, 'dev');
  const keyPair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publicKey = toBase64(
    new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey))
  );
  const sealed = sealedExecutorFake(keyPair.privateKey);
  const opened: OpenedRequest[] = [];
  const log: string[] = [];
  let acked: (ack: unknown) => void = () => undefined;

  /** The flush before the machine call: true once its answer says the change is saved. */
  async function flush(controller: ReadableStreamDefaultController<Uint8Array>): Promise<boolean> {
    const answer = new Promise((resolve) => {
      acked = resolve;
    });
    log.push('flush');
    controller.enqueue(line({ kind: 'config-intents', flushId: 'f1', intents: intents.flush }));
    return ((await answer) as { ok: boolean }).ok;
  }

  /** The lines after the machine call: a handed-back job, or the result. */
  function finish(controller: ReadableStreamDefaultController<Uint8Array>): void {
    if (mode === 'handed-back') {
      controller.enqueue(line({ kind: 'job', jobId: 'job-1', machine: 'prod', sinceLine: 0 }));
      controller.enqueue(
        line({ ...RESULT, result: { ...RESULT.result, state: 'running', jobId: 'job-1' } })
      );
      return;
    }
    const extra = mode === 'result-intents' ? { configIntents: intents.result } : {};
    controller.enqueue(line({ ...RESULT, ...extra }));
  }

  /** The command's stream: a flush that waits for its answer before the machine call, then the result. */
  function commandStream(): ReadableStream<Uint8Array> {
    return new ReadableStream({
      async start(controller) {
        if (mode === 'flush' && !(await flush(controller))) {
          controller.enqueue(
            line({ ...RESULT, result: { ...RESULT.result, success: false, exitCode: 1 } })
          );
          controller.close();
          return;
        }
        log.push('machine');
        finish(controller);
        log.push('result');
        controller.close();
      },
    });
  }

  function handle(request: OpenedRequest): Response {
    opened.push(request);
    if (request.path === PROXY_ROUTES.commandIntents) {
      log.push(`ack ${JSON.stringify(request.body)}`);
      acked(request.body);
      return Response.json({ ok: true });
    }
    if (request.path.startsWith(PROXY_ROUTES.jobPoll('job-1'))) {
      return Response.json({
        events: [],
        nextLine: 0,
        more: false,
        status: { state: 'succeeded', function: 'repository_up', exitCode: 0 },
        ...(intents.poll === undefined ? {} : { configIntents: intents.poll }),
      });
    }
    return new Response(commandStream(), { status: 200 });
  }

  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === PROXY_ROUTES.serverInfo) {
      return Response.json({ cliVersion: 'x', contractVersion: 'y', mode: 'container' });
    }
    if (path === PROXY_ROUTES.session) {
      const offer = await identity.sign({
        ephemeralPub: publicKey,
        sessionId: 's1',
        orgId: 'org-1',
        expiresAt: Date.now() + SESSION_OFFER_TTL_MS,
      });
      return Response.json({ sessionId: 's1', offer });
    }
    if (path.endsWith('/cek')) {
      // The fake opens the grant as the executor does: one that seals any key is refused.
      await sealed.acceptGrant('s1', JSON.parse(String(init?.body)) as CekHandoffBlob);
      return Response.json({ ok: true });
    }
    return sealed.serve('s1', init, handle);
  }) as typeof fetch;

  return { fetchImpl, opened, log };
}

describe('a --proxy run on a config slice', () => {
  let cek: CryptoKey;
  let store: FakeStore;
  let slicer: ProxySlicer;

  beforeEach(async () => {
    resetProxySessions();
    cek = await generateCek();
    store = await fakeStore(cek, await generateConfigKey());
    slicer = createProxySlicer(store);
  });

  function client(executor: Executor): ProxyClient {
    return new ProxyClient({
      baseUrl: 'http://localhost:8080',
      getToken: () => Promise.resolve('rdt_user'),
      getOrgId: () => Promise.resolve('org-1'),
      contractVersion: 'y',
      fetchImpl: executor.fetchImpl,
      ticketStore: null,
      sleep: () => Promise.resolve(),
      getCek: () => Promise.resolve(cek),
      slicer,
    });
  }

  const run = (executor: Executor) =>
    client(executor).run(REPO_UP.pathKey, REPO_UP.params, REPO_UP.positionals, () => undefined);

  it("seals the run's slice and its tail key beside the command", async () => {
    const executor = await fakeExecutor('plain', {});

    const outcome = await run(executor);

    expect(outcome.exitCode).toBe(0);
    const [command] = executor.opened;
    expect(command.path).toBe(PROXY_ROUTES.command);
    expect(command.slice?.slice.leaves.map((leaf) => leaf.pointer)).toEqual([
      '/machines/prod',
      '/ssh/privateKey',
    ]);
    expect(command.slice?.absent).toContain('/repositories/mail');
    expect(command.slice?.baseVersion).toBe(4);
    const requestId = (command.body as { requestId: string }).requestId;
    const raw = await exportAesKey(cek);
    expect(command.keys).toEqual({
      v: 1,
      tail: {
        scope: `run:${requestId}`,
        key: toBase64(await deriveRunTailScopeKey(raw, 'org-1', `run:${requestId}`)),
      },
      result: {
        scope: `run:${requestId}`,
        key: toBase64(await deriveRunResultScopeKey(raw, 'org-1', `run:${requestId}`)),
        cekGeneration: 2,
      },
    });
    // The CEK itself never crosses: not in the grant, not beside the command.
    expect(JSON.stringify(executor.opened)).not.toContain(toBase64(raw));
  });

  it.each(['purge-backups', 'purgeBackups'])(
    'cuts nothing and sends nothing for an agent with %s',
    async (option) => {
      const cut = vi.spyOn(slicer, 'cut');
      const executor = await fakeExecutor('plain', {});
      const purge = () =>
        client(executor).run('repo delete', { [option]: true }, { ref: 'mail' }, () => undefined);
      vi.stubEnv('REDIACC_AGENT', '1');
      _resetAgentEnvironment();
      await expect(purge()).rejects.toThrow('Only a person may delete the cloud backups of "mail"');
      expect(cut).not.toHaveBeenCalled();
      expect(executor.opened).toEqual([]);
      vi.unstubAllEnvs();
      _resetAgentEnvironment();
    }
  );

  it('saves a flushed change and answers it on the session before the machine call', async () => {
    const executor = await fakeExecutor('flush', { flush: intentsFor(store, SET_MAIL) });

    const outcome = await run(executor);

    expect(outcome.exitCode).toBe(0);
    expect(store.pushes.map((push) => push.version)).toEqual([5]);
    expect(executor.log).toEqual([
      'flush',
      `ack ${JSON.stringify({ flushId: 'f1', ok: true, version: 5 })}`,
      'machine',
      'result',
    ]);
    // The answer travelled sealed on the run's own session, with no slice of its own.
    const ack = executor.opened.find((request) => request.path === PROXY_ROUTES.commandIntents);
    expect(ack?.slice).toBeUndefined();
  });

  it('answers a flush it could not save as not saved, and fails the run naming why', async () => {
    const executor = await fakeExecutor('flush', { flush: intentsFor(store, OUTSIDE) });

    const outcome = await run(executor);

    expect(store.pushes).toHaveLength(0);
    const answer = executor.log[1] ?? '';
    expect(answer).toMatch(/^ack /);
    expect(JSON.parse(answer.slice(4))).toMatchObject({ flushId: 'f1', ok: false });
    expect(executor.log).not.toContain('machine');
    expect(outcome.success).toBe(false);
    expect(outcome.exitCode).not.toBe(0);
    expect(outcome.error).toMatch(/config change of this run was not saved/);
  });

  it("saves the result line's change", async () => {
    const executor = await fakeExecutor('result-intents', { result: intentsFor(store, SET_MAIL) });

    const outcome = await run(executor);

    expect(outcome.exitCode).toBe(0);
    expect(store.pushes).toHaveLength(1);
    expect((store.doc.resources?.repositories as Record<string, unknown>).mail).toEqual({
      repositoryGuid: 'g1',
    });
  });

  it('says what a delete whose record was not saved left behind, and how to settle it', async () => {
    const failed = async (pathKey: string) => {
      store.failPush = 'the server is gone';
      const executor = await fakeExecutor('result-intents', {
        result: intentsFor(store, SET_MAIL),
      });
      return client(executor).run(pathKey, {}, { ref: 'mail:f1' }, () => undefined);
    };

    const deleted = await failed('repo delete');
    expect(deleted.exitCode).not.toBe(0);
    expect(deleted.error).toContain('the server is gone');
    expect(deleted.error).toContain('The machine has deleted "mail:f1" or set it aside');
    expect(deleted.error).toContain('rdc repo delete mail:f1 --yes');
    // Control: another verb's unsaved change says nothing about an image.
    resetProxySessions();
    expect((await failed('repo up')).error).not.toContain('image');
  });

  it("fails the run when the result line's change cannot be saved", async () => {
    store.failPush = 'the server is gone';
    const executor = await fakeExecutor('result-intents', { result: intentsFor(store, SET_MAIL) });

    const outcome = await run(executor);

    expect(outcome.success).toBe(false);
    expect(outcome.error).toContain('the server is gone');
  });

  it("polls a handed-back job on a fresh slice and saves the poll's change", async () => {
    const executor = await fakeExecutor('handed-back', { poll: intentsFor(store, SET_MAIL) });

    const outcome = await run(executor);

    expect(outcome.exitCode).toBe(0);
    const poll = executor.opened.find((request) =>
      request.path.startsWith(PROXY_ROUTES.jobPoll('job-1'))
    );
    expect(poll?.slice?.slice.leaves.map((leaf) => leaf.pointer)).toContain('/machines/prod');
    expect(store.pushes).toHaveLength(1);
  });
});
