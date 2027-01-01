/**
 * The run recorder's sealed arguments (PLAN-ui-findings-docs-proof D11, box U6): the first event of
 * a run carries its masked arguments sealed under the run's tail key, a secret reads back as MASKED,
 * an over-cap object is stored in the truncated form, and later events never carry them.
 */

import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { deriveRunTailScopeKey, generateCek, runTailScopeOf } from '@rediacc/shared/config-crypto';
import {
  isSealedRunArgs,
  openRunArgs,
  openRunArgsWithCek,
  RUN_ARGS_MAX_BYTES,
} from '@rediacc/shared/config-crypto/run-tail';
import { describe, expect, it } from 'vitest';
import { createRunIndex } from '../run-index.js';
import type { SessionPrincipal } from '../sessions.js';

const PRINCIPAL = {
  userId: 'user-1',
  orgId: 'org-1',
  teamId: 'team-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
  tokenId: 'tok-1',
} as unknown as SessionPrincipal;

interface Posted {
  seq: number;
  state: string;
  argsSealed?: string;
}

function capture() {
  const posted: Posted[] = [];
  const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
    posted.push(JSON.parse(init?.body as string) as Posted);
    return Promise.resolve(Response.json({ ok: true }));
  }) as typeof fetch;
  return { posted, fetchImpl };
}

async function keys(runId: string) {
  const cek = new Uint8Array(await crypto.subtle.exportKey('raw', await generateCek()));
  const scopeKey = await deriveRunTailScopeKey(cek, 'org-1', runTailScopeOf(runId));
  return { cek, scopeKey };
}

type Failure = [string, { runId: string; state: string; seq: number }];

function begin(
  fetchImpl: typeof fetch,
  scopeKey: Uint8Array | undefined | (() => Promise<Uint8Array | undefined>),
  args: Parameters<ReturnType<typeof createRunIndex>['begin']>[0]['args'],
  failures: Failure[] = [],
  resultKey?: () => Promise<{ key: Uint8Array; cekGeneration: number } | undefined>
) {
  const index = createRunIndex({
    accountUrl: 'https://account.test',
    executorToken: 't',
    fetchImpl,
    onFailure: (reason, event) => failures.push([reason, event]),
  });
  const tailKey = typeof scopeKey === 'function' ? scopeKey : () => Promise.resolve(scopeKey);
  return index.begin({
    principal: PRINCIPAL,
    runId: 'run-a',
    pathKey: 'repo up',
    ...(scopeKey ? { tailKey } : {}),
    ...(resultKey ? { resultKey } : {}),
    args,
  });
}

describe('run recorder sealed arguments', () => {
  it('seals a run of `repo up app1@web-1 --token s3cret` with the token masked, and opens only with the CEK', async () => {
    const { posted, fetchImpl } = capture();
    const { cek, scopeKey } = await keys('run-a');
    const run = begin(fetchImpl, scopeKey, {
      positionals: { name: 'app1@web-1' },
      params: { token: 's3cret' },
    });
    await run.end({ state: 'succeeded', exitCode: 0 });

    const first = posted[0];
    expect(first?.seq).toBe(0);
    expect(first?.argsSealed).toBeDefined();
    expect(first?.argsSealed).not.toContain('s3cret');
    expect(isSealedRunArgs(first?.argsSealed as string)).toBe(true);
    const args = await openRunArgsWithCek(cek, 'org-1', 'run-a', first?.argsSealed as string);
    expect(args.params?.token).toBe(MASKED);
    expect(args.positionals?.name).toBe('app1@web-1');
    expect(args.truncated).toBeUndefined();
    // The CEK itself is not the key, and another run id does not open it.
    await expect(openRunArgs(cek, 'org-1', 'run-a', first?.argsSealed as string)).rejects.toThrow();
    await expect(
      openRunArgsWithCek(cek, 'org-1', 'run-b', first?.argsSealed as string)
    ).rejects.toThrow();
  });

  it('carries the arguments on the first event only', async () => {
    const { posted, fetchImpl } = capture();
    const { scopeKey } = await keys('run-a');
    const run = begin(fetchImpl, scopeKey, { params: { machine: 'm1' } });
    await run.end({ state: 'succeeded', exitCode: 0 });
    expect(posted.length).toBeGreaterThanOrEqual(2);
    expect(posted.filter((event) => event.argsSealed)).toHaveLength(1);
    expect(posted[0]?.argsSealed).toBeDefined();
  });

  it('stores an object over 1 KiB in the truncated form, option values dropped', async () => {
    const { posted, fetchImpl } = capture();
    const { cek, scopeKey } = await keys('run-a');
    const run = begin(fetchImpl, scopeKey, {
      positionals: { name: 'app1' },
      params: { machine: 'x'.repeat(RUN_ARGS_MAX_BYTES + 50), tag: 'v1' },
    });
    await run.end({ state: 'succeeded', exitCode: 0 });
    const args = await openRunArgsWithCek(cek, 'org-1', 'run-a', posted[0]?.argsSealed as string);
    expect(args.truncated).toBe(true);
    expect(args.params).toEqual({ machine: null, tag: null });
    expect(args.positionals).toEqual({ name: 'app1' });
  });

  it('control: no tail key means no stored arguments', async () => {
    const { posted, fetchImpl } = capture();
    const run = begin(fetchImpl, undefined, { params: { machine: 'm1' } });
    await run.end({ state: 'succeeded', exitCode: 0 });
    expect(posted.every((event) => event.argsSealed === undefined)).toBe(true);
  });

  it('reports arguments that fail to seal to onFailure and still delivers the event without them (review 0460a1b5.3)', async () => {
    const { posted, fetchImpl } = capture();
    const failures: Failure[] = [];
    const run = begin(
      fetchImpl,
      () => Promise.reject(new Error('the key grant is gone')),
      { params: { token: 's3cret' } },
      failures
    );
    await run.end({ state: 'succeeded', exitCode: 0 });
    expect(posted[0]?.seq).toBe(0);
    expect(posted[0]?.argsSealed).toBeUndefined();
    expect(JSON.stringify(posted)).not.toContain('s3cret');
    const argsFailure = failures.find(([reason]) => reason.includes('arguments'));
    expect(argsFailure?.[0]).toContain('the key grant is gone');
    expect(argsFailure?.[1]).toEqual({ runId: 'run-a', state: 'running', seq: 0 });
  });

  it('reports a result that fails to seal to onFailure, the end event delivered without it', async () => {
    const { posted, fetchImpl } = capture();
    const failures: Failure[] = [];
    const run = begin(fetchImpl, undefined, undefined, failures, () =>
      Promise.reject(new Error('no key'))
    );
    await run.end({ state: 'succeeded', exitCode: 0, stdout: 'secret output' });
    expect(posted.at(-1)?.state).toBe('succeeded');
    expect(JSON.stringify(posted)).not.toContain('secret output');
    expect(failures.map(([reason]) => reason)).toEqual([expect.stringMatching(/result .*no key/)]);
  });

  it('control: a run with no key reports nothing, and one that seals reports nothing', async () => {
    const failures: Failure[] = [];
    const none = begin(capture().fetchImpl, undefined, { params: { m: '1' } }, failures);
    await none.end({ state: 'succeeded', exitCode: 0, stdout: 'x' });
    const { scopeKey } = await keys('run-a');
    const sealed = begin(capture().fetchImpl, scopeKey, { params: { m: '1' } }, failures);
    await sealed.end({ state: 'succeeded', exitCode: 0, stdout: 'x' });
    expect(failures).toEqual([]);
  });
});
