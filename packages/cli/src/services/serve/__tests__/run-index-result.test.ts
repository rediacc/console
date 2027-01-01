/**
 * The executor writes the run's result object (agent/plans/PLAN-run-result-store.md RS3): when a run
 * ends it seals the structured result (cut at 256 KiB) and the output tail into one object, uploads
 * it once through the account's result route, and the row post carries no tail.
 */

import {
  deriveRunResultScopeKey,
  generateCek,
  runTailScopeOf,
} from '@rediacc/shared/config-crypto';
import {
  openRunResultWithCek,
  RUN_RESULT_MAX_BYTES,
} from '@rediacc/shared/config-crypto/run-result';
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

const GENERATION = 3;

interface Call {
  url: string;
  method: string;
  contentType: string | null;
  body: string;
}

async function setup(answer: (call: Call) => Response = () => Response.json({ ok: true })) {
  const calls: Call[] = [];
  const failures: string[] = [];
  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(url),
      method: init?.method ?? 'GET',
      contentType: new Headers(init?.headers).get('content-type'),
      body: init?.body as string,
    };
    calls.push(call);
    return Promise.resolve(answer(call));
  }) as typeof fetch;
  const cek = new Uint8Array(await crypto.subtle.exportKey('raw', await generateCek()));
  const key = await deriveRunResultScopeKey(cek, 'org-1', runTailScopeOf('run-r'));
  const index = createRunIndex({
    accountUrl: 'https://account.test/',
    executorToken: 'rdt_executor',
    fetchImpl,
    onFailure: (reason) => failures.push(reason),
  });
  const begin = (withKey = true) =>
    index.begin({
      principal: PRINCIPAL,
      runId: 'run-r',
      pathKey: 'repo list',
      ...(withKey ? { resultKey: () => Promise.resolve({ key, cekGeneration: GENERATION }) } : {}),
    });
  const posts = () =>
    calls.filter((call) => call.method === 'POST').map((call) => JSON.parse(call.body));
  const uploads = () => calls.filter((call) => call.method === 'PUT');
  const open = (sealed: string) =>
    openRunResultWithCek(
      cek,
      { orgId: 'org-1', runId: 'run-r', cekGeneration: GENERATION },
      sealed
    );
  return { begin, posts, uploads, open, failures };
}

describe('run result upload', () => {
  it('keeps the reason of a failure where the command printed nothing, and only there', async () => {
    const error = 'linode1 did not answer';
    const tailOf = async (stderr: string) => {
      const { begin, uploads, open } = await setup();
      await begin().end({ state: 'failed', exitCode: 1, stdout: '', stderr, error });
      return ((await open(uploads()[0]?.body as string)) as { tail: string }).tail;
    };
    expect(await tailOf('')).toBe(error);
    expect(await tailOf('the disk is full')).toBe('the disk is full');
  });

  it('uploads one object holding the result and the tail, and the row post carries no tail', async () => {
    const { begin, posts, uploads, open } = await setup();
    // A sealed body is random ciphertext, so a short word shows up in it by chance. A 24-char random
    // sentinel cannot, so its absence from the body proves the plaintext was sealed.
    const sentinel = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
    const stdout = JSON.stringify({ marker: sentinel });
    await begin().end({ state: 'succeeded', exitCode: 0, stdout, stderr: 'warn' });

    expect(uploads()).toHaveLength(1);
    const [upload] = uploads();
    expect(upload?.url).toBe(
      'https://account.test/account/api/v1/console/runs/run-r/result?onBehalfOfTokenId=tok-1'
    );
    expect(sentinel).toHaveLength(24);
    expect(upload?.body).not.toContain(sentinel);
    expect(await open(upload?.body as string)).toEqual({
      result: stdout,
      resultPartial: false,
      tail: `${stdout}\nwarn`,
      tailPartial: false,
    });
    expect(posts().every((post) => !('tail' in post))).toBe(true);
    expect(posts().at(-1)?.state).toBe('succeeded');
  });

  it('uploads a 300 KiB result cut and marked partial', async () => {
    const { begin, uploads, open } = await setup();
    await begin().end({ state: 'succeeded', exitCode: 0, stdout: 'x'.repeat(300 * 1024) });

    const [upload] = uploads();
    expect(upload?.url).toContain('partial=1');
    const opened = await open(upload?.body as string);
    expect(opened.resultPartial).toBe(true);
    expect(opened.result).toHaveLength(RUN_RESULT_MAX_BYTES);
  });

  it('control: a run with no result key uploads nothing and a failed upload is reported, not thrown', async () => {
    const none = await setup();
    await none.begin(false).end({ state: 'succeeded', exitCode: 0, stdout: 'secret output' });
    expect(none.uploads()).toHaveLength(0);
    expect(JSON.stringify(none.posts())).not.toContain('secret output');

    const refused = await setup((call) =>
      call.method === 'PUT' ? new Response('no', { status: 409 }) : Response.json({ ok: true })
    );
    await refused.begin().end({ state: 'succeeded', exitCode: 0, stdout: 'x' });
    expect(refused.uploads()).toHaveLength(1);
    expect(refused.failures).toEqual([expect.stringContaining('uploading its result failed')]);
  });
});
