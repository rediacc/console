/**
 * A `--proxy` run that needs the passkey of its person: it is asked for once, by the word of the executor or before the run is
 * sent, and the run goes out again with the approval under the same request id. Nobody is asked where the executor redeems no
 * approval, and no refusal is called one where the command may have run.
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  type CekHandoffBlob,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  generateCek,
  generateConfigKey,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApprovedRun, RelayedAsk } from '../../approval/relayed-tap.js';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';
import type { ProxyRunOptions } from '../proxy-client-options.js';
import { createProxySlicer } from '../proxy-slice.js';
import { type FakeStore, fakeStore, intentsFor } from './proxy-slice-fixture.js';
import { type OpenedRequest, sealedExecutorFake } from './sealed-executor-fake.js';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

type Sent = { pathKey: string; requestId: string; confirmed?: boolean } & Record<string, unknown>;
type Answer = (request: OpenedRequest, nth: number) => Response | Promise<Response>;

const PASS = { requestId: '99999999-2222-4333-8444-555555555555', pollSecret: 'a'.repeat(43) };
const RESULT = {
  kind: 'result',
  result: { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' },
  stdout: 'ok',
};
const lines = (...values: unknown[]) =>
  new Response(values.map((value) => `${JSON.stringify(value)}\n`).join(''));
const refusal = (code: string, status = 403) =>
  Response.json({ error: `said ${code}`, code }, { status });
const needsPass: Answer = ({ pass }) => (pass ? lines(RESULT) : refusal('PASSKEY_REQUIRED'));

/** An executor that answers each command as told: over a sealed session, or in clear like one that a customer runs. */
async function executorOf(answer: Answer, mode: 'container' | 'daemon' = 'container') {
  const identity = await loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, 'dev');
  const keys = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey));
  const sealed = sealedExecutorFake(keys.privateKey);
  const commands: OpenedRequest[] = [];
  const acks: unknown[] = [];
  const handle = (request: OpenedRequest) => {
    if (request.path === PROXY_ROUTES.commandIntents) {
      acks.push(request.body);
      return Response.json({ ok: true });
    }
    commands.push(request);
    return answer(request, commands.length);
  };
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === PROXY_ROUTES.serverInfo) {
      return Response.json({ cliVersion: 'x', contractVersion: 'y', mode });
    }
    if (path === PROXY_ROUTES.session) {
      const expiresAt = Date.now() + SESSION_OFFER_TTL_MS;
      const offer = await identity.sign({
        ...{ ephemeralPub: toBase64(spki), sessionId: 's1', orgId: 'org-1', expiresAt },
      });
      return Response.json({ sessionId: 's1', offer });
    }
    if (path.endsWith('/cek')) {
      await sealed.acceptGrant('s1', JSON.parse(String(init?.body)) as CekHandoffBlob);
      return Response.json({ ok: true });
    }
    if (mode === 'container') return sealed.serve('s1', init, handle);
    const body = JSON.parse(String(init?.body)) as unknown;
    return handle({ method: 'POST', path, body, headers: {} });
  }) as typeof fetch;
  return { fetchImpl, commands, acks, sent: () => commands.map(({ body }) => body as Sent) };
}
type Fake = Awaited<ReturnType<typeof executorOf>>;

describe('a --proxy run that needs the passkey', () => {
  let cek: CryptoKey;
  let store: FakeStore;
  const ask = vi.fn<(asked: RelayedAsk) => Promise<ApprovedRun | undefined>>();

  beforeEach(async () => {
    resetProxySessions();
    cek = await generateCek();
    store = await fakeStore(cek, await generateConfigKey());
    ask.mockReset();
    ask.mockImplementation(async ({ params, positionals }) => ({
      params,
      positionals: { ...positionals, ref: 'mail@prod' },
      pass: PASS,
    }));
  });

  const run = (executor: Fake, options: ProxyRunOptions = {}, pathKey = 'repo delete') =>
    new ProxyClient({
      baseUrl: 'http://localhost:8080',
      getToken: () => Promise.resolve('rdt_user'),
      getOrgId: () => Promise.resolve('org-1'),
      contractVersion: 'y',
      fetchImpl: executor.fetchImpl,
      ticketStore: null,
      sleep: () => Promise.resolve(),
      getCek: () => Promise.resolve(cek),
      slicer: createProxySlicer(store),
      askPasskey: ask,
    }).run(pathKey, {}, { ref: 'mail' }, () => undefined, undefined, options);

  it('asks once the executor says so, and sends the run again with what was approved', async () => {
    const executor = await executorOf(needsPass);
    expect(await run(executor)).toMatchObject({ success: true, isApproved: true });
    expect(ask).toHaveBeenCalledTimes(1);
    const [first, second] = executor.sent();
    expect(executor.commands.map(({ pass }) => pass)).toEqual([undefined, PASS]);
    expect(second.requestId).toBe(first.requestId);
    expect(second.positionals).toEqual({ ref: 'mail@prod' });
    const [asked] = ask.mock.calls[0];
    expect(asked.runRequestId).toBe(first.requestId);
    expect(asked.entry.pathKey).toBe('repo delete');
    // The values are hashed under the key that the executor gets with this run, and the app is looked up in the same config.
    expect(asked.stepKey).toMatchObject({ configId: store.configId });
    expect(Object.keys(asked.config.resources?.machines ?? {})).toContain('prod');
  });

  it('asks as well where the command itself ends for the lack of it', async () => {
    const late = { ...RESULT.result, success: false, exitCode: 4, errorCode: 'PASSKEY_REQUIRED' };
    const executor = await executorOf(({ pass }) =>
      lines(pass ? RESULT : { ...RESULT, result: late })
    );
    expect(await run(executor)).toMatchObject({ success: true });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks nobody for a run that failed for another reason', async () => {
    const failed = { ...RESULT.result, success: false, exitCode: 1, errorCode: 'UNREACHABLE' };
    const executor = await executorOf(() => lines({ ...RESULT, result: failed }));
    expect(await run(executor)).toMatchObject({ success: false, errorCode: 'UNREACHABLE' });
    const refusing = await executorOf(() => refusal('GRAND_REPO_DENIED'));
    resetProxySessions();
    await expect(run(refusing)).rejects.toThrow('GRAND_REPO_DENIED');
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks nobody for a run that needs none', async () => {
    const executor = await executorOf(() => lines(RESULT));
    const outcome = await run(executor);
    expect(outcome.isApproved).toBeUndefined();
    expect(ask).not.toHaveBeenCalled();
    expect(executor.commands).toHaveLength(1);
  });

  it('ends with the words of the executor where nobody can be asked', async () => {
    ask.mockResolvedValue(undefined);
    const executor = await executorOf(needsPass);
    await expect(run(executor)).rejects.toMatchObject({
      code: 'PASSKEY_REQUIRED',
      message: 'said PASSKEY_REQUIRED',
    });
    expect(executor.commands).toHaveLength(1);
  });

  it('asks nobody twice: an approval that let nothing in ends the command', async () => {
    const executor = await executorOf(({ pass }) =>
      refusal(pass ? 'PASS_REFUSED' : 'PASSKEY_REQUIRED')
    );
    await expect(run(executor)).rejects.toMatchObject({ message: 'said PASS_REFUSED' });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(executor.commands).toHaveLength(2);
  });

  it('sends the same run and approval again after a lost connection', async () => {
    const executor = await executorOf((_request, nth) => {
      if (nth === 1) return refusal('PASSKEY_REQUIRED');
      if (nth === 2) throw new TypeError('fetch failed');
      return lines(RESULT);
    });
    expect(await run(executor)).toMatchObject({ success: true });
    expect(ask).toHaveBeenCalledTimes(1);
    const ids = executor.sent().map(({ requestId }) => requestId);
    expect(new Set(ids).size).toBe(1);
    expect(executor.commands.at(-1)?.pass).toEqual(PASS);
  });

  it('says that the outcome is unknown, and not that nothing ran, for a refusal after a lost connection', async () => {
    const broken = new ReadableStream({ start: (c) => c.error(new Error('lost')) });
    const executor = await executorOf((_request, nth) => {
      if (nth === 1) return refusal('PASSKEY_REQUIRED');
      return nth === 2 ? new Response(broken) : refusal('PASS_REFUSED');
    });
    await expect(run(executor)).rejects.toThrow('It is not known whether the command ran');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks nobody for an executor that is spoken to in clear', async () => {
    const executor = await executorOf(() => refusal('PASSKEY_REQUIRED'), 'daemon');
    await expect(run(executor)).rejects.toThrow('said PASSKEY_REQUIRED');
    expect(ask).not.toHaveBeenCalled();
  });

  it('lets no word beside the line answer a question of an approved run', async () => {
    const executor = await executorOf(needsPass);
    await run(executor, { confirmed: true, question: 'Delete mail?' });
    expect(ask.mock.calls[0][0].question).toBe('Delete mail?');
    expect(executor.sent().map(({ confirmed }) => confirmed)).toEqual([true, undefined]);
  });

  it('writes a --yes from the environment into the line that is approved', async () => {
    const executor = await executorOf(needsPass);
    await run(executor, { confirmed: true });
    expect(ask.mock.calls[0][0].params).toEqual({ yes: true });
    expect(ask.mock.calls[0][0].question).toBeUndefined();
  });

  it('saves and answers a change of the config once, although a repeat hears of it again', async () => {
    const added = { op: 'set', pointer: '/repositories/mail', value: { repositoryGuid: 'g1' } };
    const flush = { kind: 'config-intents', flushId: 'f1', intents: intentsFor(store, [added]) };
    const text = `${JSON.stringify(flush)}\n`;
    const executor = await executorOf((_request, nth) => {
      if (nth === 1) return refusal('PASSKEY_REQUIRED');
      if (nth === 3) return lines(flush, RESULT);
      let sent = false;
      return new Response(
        new ReadableStream({
          pull(c) {
            if (sent) c.error(new Error('lost'));
            else c.enqueue(new TextEncoder().encode(text));
            sent = true;
          },
        })
      );
    });
    expect(await run(executor)).toMatchObject({ success: true });
    expect(executor.commands).toHaveLength(3);
    expect(executor.acks).toHaveLength(1);
    expect(store.pushes).toHaveLength(1);
  });

  describe('where the account server wants an approval before the run', () => {
    const gateOf = (needsPassKey = false) => ({
      reasons: ['delete' as const],
      askHere: vi.fn(() => Promise.resolve()),
      needsPass: needsPassKey,
    });
    const placed = {
      mail: {
        grand: 'latest',
        placement: { machine: 'prod' },
        tags: { latest: { repositoryGuid: 'g1' } },
      },
    };

    it('asks for the approval that the executor redeems, before anything is sent', async () => {
      Object.assign(store.doc.resources ?? {}, { repositories: placed });
      const executor = await executorOf(needsPass);
      const gate = gateOf();
      await run(executor, { gate });
      expect(executor.commands.map(({ pass }) => pass)).toEqual([PASS]);
      expect(ask.mock.calls[0][0].reasons).toEqual(['delete']);
      expect(gate.askHere).not.toHaveBeenCalled();
    });

    it('asks here for a run whose approval the executor cannot redeem, and sends it without one', async () => {
      const executor = await executorOf(() => lines(RESULT));
      const gate = gateOf();
      // The config does not say where this app is, so the page could not name the server.
      await run(executor, { gate });
      expect(gate.askHere).toHaveBeenCalledTimes(1);
      expect(ask).not.toHaveBeenCalled();
      expect(executor.commands.map(({ pass }) => pass)).toEqual([undefined]);
    });

    it('asks here for an executor that is spoken to in clear', async () => {
      const executor = await executorOf(() => lines(RESULT), 'daemon');
      const gate = gateOf(true);
      await run(executor, { gate });
      expect(gate.askHere).toHaveBeenCalledTimes(1);
      expect(ask).not.toHaveBeenCalled();
    });

    it('sends nothing where that approval was declined', async () => {
      const executor = await executorOf(() => lines(RESULT));
      const gate = { ...gateOf(), askHere: () => Promise.reject(new Error('declined')) };
      await expect(run(executor, { gate })).rejects.toThrow('declined');
      expect(executor.commands).toEqual([]);
    });
  });
});
