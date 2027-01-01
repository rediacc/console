/**
 * A run that came with a pass, over the real HTTP surface and a real sealed channel: the approval is redeemed once and last, one
 * sending runs once however often it arrives, and nothing but a clear yes lets it in.
 */

import { randomUUID } from 'node:crypto';
import { questionDigest } from '@rediacc/shared/approval';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-relayed-pass-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import type { ServeDeps } from '../deps.js';
import type { RedeemPass } from '../relayed-pass.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
} from './writeback-harness.js';

const RESTART = {
  pathKey: 'machine restart-services',
  params: { 'include-docker': true },
  positionals: { name: 'm1' },
};

const storedConfig = () =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000d3',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
        },
      },
    },
    state: { repos: { shop: { latest: { networkId: 2816 } } } },
    encryption: { mode: 'plaintext' },
  }) as unknown as RdcConfig;

const newPass = () => ({ requestId: randomUUID(), pollSecret: 'a'.repeat(43) });
const codeOf = async (response: Response) => ((await response.json()) as { code?: string }).code;

/** An account server that knows the caller by this role, and takes its audit events or not. */
const authOf = (orgRole: 'owner' | 'admin' | 'member', audit: object) =>
  ({
    verify: () =>
      Promise.resolve({
        ...{ userId: 'user-owner', userEmail: 'owner@example.com', orgRole },
        ...{ orgId: 'org-1', teamId: null, tokenId: 'token-1' },
      }),
    canWriteAudit: () => Promise.resolve(audit),
  }) as unknown as ServeDeps['auth'];

describe('a run that came with a pass', () => {
  let executor: ContainerExecutor | undefined;
  const execute = vi.fn();

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
    execute.mockReset();
  });

  async function boot(redeem: RedeemPass, overrides: Partial<ServeDeps> = {}) {
    execute.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { success: true, exitCode: 0, durationMs: 1, stdout: '{}' };
    });
    const store = await createFakeConfigStore(storedConfig());
    executor = await bootContainerExecutor(
      store,
      { execute },
      { redeemPass: redeem, ...overrides }
    );
    await executor.grantKey();
    return executor;
  }

  it('asks for the passkey without one, and redeems nothing', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const refused = await server.post({ ...RESTART, requestId: randomUUID() });
    expect([refused.status, await codeOf(refused)]).toEqual([403, 'PASSKEY_REQUIRED']);
    expect(redeem).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('runs once for three sends of one approval, and each gets the outcome', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const body = { ...RESTART, requestId: randomUUID() };
    const pass = newPass();
    const together = await Promise.all([server.post(body, { pass }), server.post(body, { pass })]);
    const texts = await Promise.all(together.map((response) => response.text()));
    const calls = execute.mock.calls.length;
    const later = await (await server.post(body, { pass })).text();
    expect(calls).toBeGreaterThan(0);
    expect(execute).toHaveBeenCalledTimes(calls);
    expect(redeem).toHaveBeenCalledTimes(1);
    for (const text of [...texts, later]) expect(text).toContain('"kind":"result"');
  });

  it('keeps a refusal of the account server: a repeat is not let in and not asked again', async () => {
    // A second redeem would answer yes, so only the memory keeps the repeat out.
    const redeem = vi.fn<RedeemPass>(async () => true).mockResolvedValueOnce(false);
    const server = await boot(redeem);
    const body = { ...RESTART, requestId: randomUUID() };
    const pass = newPass();
    const first = await server.post(body, { pass });
    const second = await server.post(body, { pass });
    expect([first.status, second.status]).toEqual([403, 403]);
    expect(await codeOf(second)).toBe('PASS_REFUSED');
    expect(redeem).toHaveBeenCalledTimes(1);
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not attach by the request id alone: another pass is redeemed for itself', async () => {
    const redeem = vi.fn<RedeemPass>(async () => false).mockResolvedValueOnce(true);
    const server = await boot(redeem);
    const body = { ...RESTART, requestId: randomUUID() };
    const first = await server.post(body, { pass: newPass() });
    await first.text();
    const calls = execute.mock.calls.length;
    const other = await server.post(body, { pass: newPass() });
    expect(other.status).toBe(403);
    expect(redeem).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledTimes(calls);
  });

  it("redeems nothing for an AI's run", async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const body = { ...RESTART, requestId: randomUUID(), agent: true };
    const refused = await server.post(body, { pass: newPass() });
    expect(refused.status).toBe(403);
    expect(redeem).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('leaves the approval alone for an AI whose run needs none, and uses it for a person', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const plain = { ...RESTART, params: {} };
    for (const [agent, times] of [
      [true, 0],
      [false, 1],
    ] as const) {
      const body = { ...plain, requestId: randomUUID(), agent };
      const answer = await server.post(body, { pass: newPass() });
      expect(answer.status).toBe(200);
      await answer.text();
      expect(redeem).toHaveBeenCalledTimes(times);
    }
  });

  const DELETE = { pathKey: 'repo delete', params: {}, positionals: { ref: 'shop' } };
  const resultOf = async (response: Response) => {
    const lines = (await response.text()).trim().split('\n');
    const last = JSON.parse(lines.at(-1) ?? '{}') as {
      result?: { success: boolean; error?: string; confirmQuestion?: string };
    };
    return last.result;
  };
  const changes = () =>
    execute.mock.calls.filter(([call]) => call.functionName.startsWith('repository_delete_'));

  it('redeems for the person and the organization of the bearer, and for the run that it opened', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const requestId = randomUUID();
    const pass = newPass();
    await (await server.post({ ...RESTART, requestId }, { pass })).text();
    expect(redeem).toHaveBeenCalledTimes(1);
    const [run] = redeem.mock.calls[0];
    expect(run).toMatchObject({
      pass,
      runRequestId: requestId,
      principal: { userId: 'user-owner', orgId: 'org-1' },
    });
  });

  it('leaves the approval alone for a member, whom no passkey would let in', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem, { auth: authOf('member', { ok: true }) });
    const refused = await server.post({ ...DELETE, requestId: randomUUID() }, { pass: newPass() });
    expect([refused.status, await codeOf(refused)]).toEqual([403, 'POLICY_DENIED']);
    expect(redeem).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ['member', 'without a policy', 403, 'POLICY_DENIED', 0],
    ['member', 'where the policy lets everybody', 200, undefined, 1],
    ['admin', 'without a policy', 200, undefined, 1],
  ] as const)(
    'the policy says whether a %s runs a command on a whole server, %s: %i',
    async (orgRole, policy, status, code, times) => {
      const redeem = vi.fn<RedeemPass>(async () => true);
      const server = await boot(redeem, {
        auth: authOf(orgRole, { ok: true }),
        ...(policy === 'without a policy' ? {} : { authorize: () => ({}) as never }),
      });
      const prune = {
        pathKey: 'machine prune',
        params: { yes: true },
        positionals: { name: 'm1' },
      };
      const answer = await server.post({ ...prune, requestId: randomUUID() }, { pass: newPass() });
      expect(answer.status).toBe(status);
      if (code) expect(await codeOf(answer)).toBe(code);
      else await answer.text();
      expect(redeem).toHaveBeenCalledTimes(times);
      if (times === 0) expect(execute).not.toHaveBeenCalled();
    }
  );

  it('leaves it alone for a command that takes none', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const push = { pathKey: 'machine infra push', params: {}, positionals: { machine: 'm1' } };
    const refused = await server.post({ ...push, requestId: randomUUID() }, { pass: newPass() });
    expect([refused.status, await codeOf(refused)]).toEqual([403, 'PASS_REFUSED']);
    expect(redeem).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('leaves it alone when the change could not be recorded', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem, { auth: authOf('owner', { ok: false, reason: 'no scope' }) });
    const refused = await server.post({ ...RESTART, requestId: randomUUID() }, { pass: newPass() });
    expect(refused.status).toBe(503);
    expect(redeem).not.toHaveBeenCalled();
  });

  it('hands the question back, and no word beside the line answers it', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const body = { ...DELETE, requestId: randomUUID(), confirmed: true };
    const result = await resultOf(await server.post(body, { pass: newPass() }));
    expect(result?.confirmQuestion).toMatch(/\?/);
    expect(redeem).toHaveBeenCalledTimes(1);
    expect(changes()).toEqual([]);
  });

  it('runs on with an approval for that question, which is redeemed as a run of its own', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const first = { ...DELETE, requestId: randomUUID() };
    const asked = await resultOf(await server.post(first, { pass: newPass() }));
    const confirmedQuestion = await questionDigest(asked?.confirmQuestion ?? '');
    const second = { ...DELETE, params: { yes: true }, requestId: randomUUID(), confirmedQuestion };
    const done = await resultOf(await server.post(second, { pass: newPass() }));
    expect(done?.confirmQuestion).toBeUndefined();
    expect(changes()).toHaveLength(1);
    const [one, two] = redeem.mock.calls.map(([run]) => run.digest);
    expect(one).not.toBe(two);
    expect(redeem).toHaveBeenCalledTimes(2);
  });

  it('redeems for the run with its question, which is another one than the same run without', async () => {
    const redeem = vi.fn<RedeemPass>(async () => false);
    const server = await boot(redeem);
    const body = { ...DELETE, params: { yes: true }, requestId: randomUUID() };
    for (const confirmedQuestion of [undefined, 'a'.repeat(64), 'b'.repeat(64)]) {
      const asked = confirmedQuestion === undefined ? body : { ...body, confirmedQuestion };
      expect((await server.post(asked, { pass: newPass() })).status).toBe(403);
    }
    expect(new Set(redeem.mock.calls.map(([run]) => run.digest)).size).toBe(3);
  });

  it('stops at another question than the one that was approved, with nothing changed', async () => {
    const server = await boot(async () => true);
    const confirmedQuestion = await questionDigest('Delete something else?');
    const body = { ...DELETE, params: { yes: true }, requestId: randomUUID(), confirmedQuestion };
    const result = await resultOf(await server.post(body, { pass: newPass() }));
    expect(result).toMatchObject({ success: false });
    expect(result?.error).toContain('asks something else');
    expect(result?.confirmQuestion).toBeUndefined();
    expect(changes()).toEqual([]);
  });

  it('answers every question for a --yes that was in the approved line', async () => {
    const server = await boot(async () => true);
    const body = { ...DELETE, params: { yes: true }, requestId: randomUUID() };
    await (await server.post(body, { pass: newPass() })).text();
    expect(changes()).toHaveLength(1);
  });

  it('refuses a question that the line does not say yes to, and redeems nothing', async () => {
    const redeem = vi.fn<RedeemPass>(async () => true);
    const server = await boot(redeem);
    const body = { ...DELETE, requestId: randomUUID(), confirmedQuestion: 'a'.repeat(64) };
    expect((await server.post(body, { pass: newPass() })).status).toBe(400);
    expect(redeem).not.toHaveBeenCalled();
  });
});
