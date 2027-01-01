/**
 * The sealed exec channel (PLAN-config-unlock-security Design E2-E3): v3 key grants derive the same
 * per-direction keys on both sides, requests open only in strict counter order, response frames
 * open only in sequence and under their request, and a request swapped after its approval fails at
 * the executor.
 */

import { describe, expect, it, vi } from 'vitest';
import { getCommand } from '../../cli-contract/index.js';
import { omitKey } from '../../utils/omit-key.js';
import { fromBase64 } from '../aes.js';
import {
  APPROVAL_ATTESTATION_TTL_MS,
  approvalChallenge,
  newApprovalNonce,
  signApprovalAttestation,
  verifyApprovalAttestation,
  verifySealedApproval,
} from '../exec-approval.js';
import {
  ExecChannelClient,
  type ExecChannelContext,
  ExecChannelError,
  ExecChannelExecutor,
  type ExecChannelKeys,
  toBase64Url,
} from '../exec-channel.js';
import {
  decodeFrameHeader,
  encodeFrameHeader,
  encodeJson,
  openResponseStream,
  parseSealedRequestPayload,
  sealRequest,
  sealResponseStream,
} from '../exec-transport.js';
import { executorSessionBinding } from '../executor-identity.js';
import {
  cekHandoffDecrypt,
  cekHandoffEncrypt,
  execChannelGrantDecrypt,
  execChannelGrantEncrypt,
  HANDOFF_BOUND_VERSION,
  HANDOFF_CHANNEL_VERSION,
  HandoffBindingError,
} from '../handoff.js';
import {
  decodeRunDescriptor,
  describeRun,
  encodeRunDescriptor,
  verifyRunDescriptor,
} from '../run-descriptor.js';

const CTX: ExecChannelContext = {
  sessionId: 'sess-1',
  orgId: 'org-1',
  target: 'dev',
};
const OTHER: ExecChannelContext = {
  sessionId: 'sess-2',
  orgId: 'org-1',
  target: 'dev',
};

function code(error: unknown): string | undefined {
  return error instanceof ExecChannelError ? error.code : undefined;
}

async function refusal(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return code(error) ?? String(error);
  }
  return 'resolved';
}

/** A grant sealed by the client and opened by the executor; both channel halves from it. */
async function grantedPair(ctx: ExecChannelContext = CTX) {
  const executorKeys = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const binding = executorSessionBinding(ctx);
  const sealed = await execChannelGrantEncrypt(executorKeys.publicKey, binding);
  const opened = await execChannelGrantDecrypt(sealed.blob, executorKeys.privateKey, binding);
  return {
    sealed,
    opened,
    executorKeys,
    binding,
    client: new ExecChannelClient(sealed.channel, ctx),
    executor: new ExecChannelExecutor(opened, ctx),
  };
}

const text = (s: string) => new TextEncoder().encode(s);
const read = (b: Uint8Array) => new TextDecoder().decode(b);

describe('v3 channel grant', () => {
  it('seals no key and derives the same channel keys on both sides', async () => {
    const { sealed, opened, client, executor } = await grantedPair();
    expect(sealed.blob.v).toBe(HANDOFF_CHANNEL_VERSION);
    // The sealed payload is the short grant marker plus the GCM tag: no 32-byte key fits in it.
    const ct = fromBase64(sealed.blob.ct);
    expect(ct.byteLength - 16).toBe(
      new TextEncoder().encode('rediacc exec channel grant v3').length
    );
    expect(Object.keys(opened)).toEqual(expect.arrayContaining(['c2e', 'e2c']));
    expect(Object.keys(opened)).toHaveLength(2);
    for (const key of [sealed.channel.c2e, sealed.channel.e2c, opened.c2e]) {
      expect(key.extractable).toBe(false);
    }
    const frame = await client.sealRequest(text('hello'));
    expect(read((await executor.openRequest(frame)).plaintext)).toBe('hello');
  });

  it('refuses a v3 grant relabelled v2, and a v2 key grant on the channel path', async () => {
    const { sealed, executorKeys, binding } = await grantedPair();
    const relabelled = { ...sealed.blob, v: HANDOFF_BOUND_VERSION };
    await expect(cekHandoffDecrypt(relabelled, executorKeys.privateKey, binding)).rejects.toThrow();
    await expect(
      execChannelGrantDecrypt(relabelled, executorKeys.privateKey, binding)
    ).rejects.toBeInstanceOf(HandoffBindingError);
    // A grant that seals a CEK, relabelled v3 to reach the channel path, does not open there.
    const keyGrant = await cekHandoffEncrypt(
      crypto.getRandomValues(new Uint8Array(32)),
      executorKeys.publicKey,
      binding
    );
    await expect(
      execChannelGrantDecrypt(
        { ...keyGrant, v: HANDOFF_CHANNEL_VERSION },
        executorKeys.privateKey,
        binding
      )
    ).rejects.toThrow();
  });

  it('does not open under another session binding', async () => {
    const { sealed, executorKeys } = await grantedPair();
    await expect(
      execChannelGrantDecrypt(sealed.blob, executorKeys.privateKey, executorSessionBinding(OTHER))
    ).rejects.toThrow();
  });
});

describe('request counters', () => {
  it('opens requests in order', async () => {
    const { client, executor } = await grantedPair();
    for (let i = 1; i <= 3; i++) {
      const opened = await executor.openRequest(await client.sealRequest(text(`r${i}`)));
      expect(opened.n).toBe(i);
      expect(read(opened.plaintext)).toBe(`r${i}`);
    }
  });

  it('refuses a replayed request', async () => {
    const { client, executor } = await grantedPair();
    const frame = await client.sealRequest(text('once'));
    await executor.openRequest(frame);
    expect(await refusal(executor.openRequest(frame))).toBe('EXEC_CHANNEL_REPLAY');
  });

  it('refuses a gap', async () => {
    const { client, executor } = await grantedPair();
    await client.sealRequest(text('dropped'));
    const second = await client.sealRequest(text('second'));
    expect(await refusal(executor.openRequest(second))).toBe('EXEC_CHANNEL_GAP');
  });

  it('refuses a reorder: the later request first is a gap, the earlier one after it a replay', async () => {
    const { client, executor } = await grantedPair();
    const first = await client.sealRequest(text('first'));
    const second = await client.sealRequest(text('second'));
    const third = await client.sealRequest(text('third'));
    await executor.openRequest(first);
    expect(await refusal(executor.openRequest(third))).toBe('EXEC_CHANNEL_GAP');
    await executor.openRequest(second);
    await executor.openRequest(third);
    expect(await refusal(executor.openRequest(second))).toBe('EXEC_CHANNEL_REPLAY');
  });

  it('refuses a body from another session', async () => {
    const a = await grantedPair(CTX);
    const b = await grantedPair(OTHER);
    const frame = await b.client.sealRequest(text('elsewhere'));
    // Named for the other session: refused by name.
    expect(await refusal(a.executor.openRequest(frame))).toBe('EXEC_CHANNEL_WRONG_SESSION');
    // Relabelled for this session: the AAD differs, so it does not open.
    expect(await refusal(a.executor.openRequest({ ...frame, s: CTX.sessionId }))).toBe(
      'EXEC_CHANNEL_TAMPERED'
    );
  });

  it('a tampered frame does not advance the counter', async () => {
    const { client, executor } = await grantedPair();
    const frame = await client.sealRequest(text('genuine'));
    const tampered = {
      ...frame,
      ct: frame.ct.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')),
    };
    expect(await refusal(executor.openRequest(tampered))).toBe('EXEC_CHANNEL_TAMPERED');
    expect(read((await executor.openRequest(frame)).plaintext)).toBe('genuine');
  });

  it('two racing opens of one counter admit exactly one', async () => {
    const { client, executor } = await grantedPair();
    const frame = await client.sealRequest(text('race'));
    const results = await Promise.allSettled([
      executor.openRequest(frame),
      executor.openRequest(frame),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('a rewound counter is reused by the next request', async () => {
    const { client, executor } = await grantedPair();
    const refusedBeforeExecutor = await client.sealRequest(text('never delivered'));
    client.rewind(refusedBeforeExecutor.n);
    const next = await client.sealRequest(text('delivered'));
    expect(next.n).toBe(refusedBeforeExecutor.n);
    expect(read((await executor.openRequest(next)).plaintext)).toBe('delivered');
  });

  it('a GET frame round-trips through its header form', async () => {
    const { client } = await grantedPair();
    const frame = await client.sealRequest(text('poll'));
    expect(decodeFrameHeader(encodeFrameHeader(frame))).toEqual(frame);
    expect(() => decodeFrameHeader('not-a-frame')).toThrow(ExecChannelError);
  });
});

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(text(chunk));
      controller.close();
    },
  });
}

function collect(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

async function sealedLines(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  return (await collect(stream)).split('\n').filter(Boolean);
}

function linesStream(lines: string[]): ReadableStream<Uint8Array> {
  return streamOf(...lines.map((l) => `${l}\n`));
}

describe('response frames', () => {
  it('a streamed response opens in order with its status and content type', async () => {
    const { client, executor } = await grantedPair();
    const request = await client.sealRequest(text('{}'));
    const { n } = await executor.openRequest(request);
    const sealed = sealResponseStream(
      executor,
      n,
      { status: 200, contentType: 'application/x-ndjson' },
      streamOf('{"a":1}\n', '{"b":2}\n')
    );
    const opened = await openResponseStream(client, n, sealed);
    expect(opened.head).toEqual({
      status: 200,
      contentType: 'application/x-ndjson',
    });
    expect(await collect(opened.body)).toBe('{"a":1}\n{"b":2}\n');
  });

  it('refuses a truncated stream, a dropped frame, a repeat and a frame of another request', async () => {
    const { client, executor } = await grantedPair();
    await executor.openRequest(await client.sealRequest(text('1')));
    await executor.openRequest(await client.sealRequest(text('2')));
    const head = { status: 200, contentType: 'text/plain' };
    const lines1 = await sealedLines(sealResponseStream(executor, 1, head, streamOf('x', 'y')));
    const lines2 = await sealedLines(sealResponseStream(executor, 2, head, streamOf('z')));
    const bodyError = async (lines: string[], n: number) => {
      try {
        const opened = await openResponseStream(client, n, linesStream(lines));
        await collect(opened.body);
      } catch (error) {
        return code(error);
      }
      return 'resolved';
    };
    expect(await bodyError(lines1, 1)).toBe('resolved');
    expect(await bodyError(lines1.slice(0, -1), 1)).toBe('EXEC_CHANNEL_TRUNCATED');
    expect(await bodyError([lines1[0], lines1[2], lines1[3]], 1)).toBe('EXEC_CHANNEL_GAP');
    expect(await bodyError([lines1[0], lines1[1], lines1[1], lines1[2]], 1)).toBe(
      'EXEC_CHANNEL_REPLAY'
    );
    expect(await bodyError(lines2, 1)).toBe('EXEC_CHANNEL_WRONG_SESSION');
    // A frame of request 2 renumbered as request 1 does not open: n is in the AAD.
    const moved = lines2.map((l) => JSON.stringify({ ...JSON.parse(l), n: 1 }));
    expect(await bodyError(moved, 1)).toBe('EXEC_CHANNEL_TAMPERED');
  });

  it('refuses a frame that arrives after the one saying fin (control: the stream without it resolves)', async () => {
    const { client, executor } = await grantedPair();
    await executor.openRequest(await client.sealRequest(text('1')));
    const head = { status: 200, contentType: 'text/plain' };
    const lines = await sealedLines(sealResponseStream(executor, 1, head, streamOf('x', 'y')));
    const drain = async (sent: string[]) => {
      try {
        const opened = await openResponseStream(client, 1, linesStream(sent));
        await collect(opened.body);
      } catch (error) {
        return code(error);
      }
      return 'resolved';
    };
    expect(await drain(lines)).toBe('resolved');
    expect(await drain([...lines, lines[1]])).toBe('EXEC_CHANNEL_GAP');
    expect(await drain([...lines, 'not json'])).toBe('EXEC_CHANNEL_MALFORMED');
  });

  it('a stream held open after fin does not hang the reader, and a trailing frame is still refused', async () => {
    const { client, executor } = await grantedPair();
    await executor.openRequest(await client.sealRequest(text('1')));
    const head = { status: 200, contentType: 'text/plain' };
    const lines = await sealedLines(sealResponseStream(executor, 1, head, streamOf('x', 'y')));
    const heldOpen = (sent: string[]): ReadableStream<Uint8Array> =>
      new ReadableStream({
        start(controller) {
          for (const line of sent) controller.enqueue(text(`${line}\n`));
          // No close(): the transport keeps the stream open after the last frame.
        },
      });
    const opened = await openResponseStream(client, 1, heldOpen(lines));
    const outcome = await Promise.race([
      collect(opened.body).then(() => 'drained'),
      new Promise((resolve) => setTimeout(() => resolve('hung'), 3000)),
    ]);
    expect(outcome).toBe('drained');
    // Control: a trailing frame on a held-open stream is still refused.
    const refused = await openResponseStream(client, 1, heldOpen([...lines, lines[1] as string]));
    await expect(collect(refused.body)).rejects.toMatchObject({
      code: 'EXEC_CHANNEL_GAP',
    });
  });

  it('a frame arriving after the grace is refused through `settled` (control: a clean end resolves it)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { client, executor } = await grantedPair();
      await executor.openRequest(await client.sealRequest(text('1')));
      const head = { status: 200, contentType: 'text/plain' };
      const lines = await sealedLines(sealResponseStream(executor, 1, head, streamOf('x', 'y')));
      const open = async (sent: string[], later: string[], end: boolean) => {
        let feed!: ReadableStreamDefaultController<Uint8Array>;
        const sealed = new ReadableStream<Uint8Array>({
          start(controller) {
            feed = controller;
            for (const line of sent) controller.enqueue(text(`${line}\n`));
          },
        });
        const opened = await openResponseStream(client, 1, sealed);
        const drained = collect(opened.body);
        let text_: string | undefined;
        void drained.then((value) => {
          text_ = value;
        });
        // The pull that arms the grace timer runs on a later tick than the first advance. The bound is wall time, not a tick count: the sealed frames decrypt on the crypto thread pool, so a loaded machine needs more ticks than an idle one.
        const deadline = Date.now() + 20_000;
        while (text_ === undefined && Date.now() < deadline) {
          await vi.advanceTimersByTimeAsync(300);
          await new Promise<void>((resolve) => setImmediate(resolve));
        }
        expect(text_).toBe('xy');
        for (const line of later) feed.enqueue(text(`${line}\n`));
        if (end) feed.close();
        return opened.settled;
      };
      await expect(open(lines, [], true)).resolves.toBeUndefined();
      await expect(open(lines, [lines[1] as string], false)).rejects.toMatchObject({
        code: 'EXEC_CHANNEL_GAP',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a request sealed for the executor does not open as a response (directions differ)', async () => {
    const { client } = await grantedPair();
    const frame = await client.sealRequest(encodeJson({ status: 200, contentType: null }));
    const forged = JSON.stringify({
      v: 1,
      n: frame.n,
      q: 0,
      fin: true,
      iv: frame.iv,
      ct: frame.ct,
    });
    await expect(openResponseStream(client, frame.n, linesStream([forged]))).rejects.toMatchObject({
      code: 'EXEC_CHANNEL_TAMPERED',
    });
  });
});

describe('sealed request payload', () => {
  it('round-trips and refuses a malformed payload', async () => {
    const { client, executor } = await grantedPair();
    const frame = await sealRequest(client, {
      method: 'POST',
      path: '/v1/command',
      contentType: 'application/json',
      body: btoa('{}'),
    });
    const opened = parseSealedRequestPayload((await executor.openRequest(frame)).plaintext);
    expect(opened.path).toBe('/v1/command');
    expect(() => parseSealedRequestPayload(text('{"method":"GET"}'))).toThrow(ExecChannelError);
  });
});

describe('the pass inside a sealed request', () => {
  const REQUEST_ID = '11111111-2222-4333-8444-555555555555';
  const SECRET = 'A-_z'.repeat(10).concat('xyz');
  const open = (extra: Record<string, unknown>) =>
    parseSealedRequestPayload(
      text(JSON.stringify({ method: 'POST', path: '/v1/command', ...extra }))
    );
  const refusal = (extra: Record<string, unknown>): ExecChannelError => {
    try {
      open(extra);
    } catch (error) {
      if (error instanceof ExecChannelError) return error;
      throw error;
    }
    throw new Error(`taken: ${JSON.stringify(extra)}`);
  };

  it('comes out as it was sealed, and a request without one has none', () => {
    const pass = { requestId: REQUEST_ID, pollSecret: SECRET };
    expect(open({ pass }).pass).toEqual(pass);
    expect(open({})).not.toHaveProperty('pass');
  });

  it.each([
    ['null', null],
    ['a text', REQUEST_ID],
    ['a list', [REQUEST_ID, SECRET]],
    ['no field', {}],
    ['no secret', { requestId: REQUEST_ID }],
    ['no id', { pollSecret: SECRET }],
    ['a further field', { requestId: REQUEST_ID, pollSecret: SECRET, digest: 'a'.repeat(64) }],
    [
      'an id in capitals',
      { requestId: 'AAAAAAAA-2222-4333-8444-555555555555', pollSecret: SECRET },
    ],
    ['an id with a way out of its path', { requestId: `${REQUEST_ID}/../x`, pollSecret: SECRET }],
    ['an id after a slash', { requestId: `/${REQUEST_ID}`, pollSecret: SECRET }],
    ['an id before a newline', { requestId: `${REQUEST_ID}\n`, pollSecret: SECRET }],
    ['an id that is a list', { requestId: [REQUEST_ID], pollSecret: SECRET }],
    ['a short secret', { requestId: REQUEST_ID, pollSecret: SECRET.slice(1) }],
    ['a long secret', { requestId: REQUEST_ID, pollSecret: `${SECRET}A` }],
    ['a secret before a newline', { requestId: REQUEST_ID, pollSecret: `${SECRET}\n` }],
    ['a padded secret', { requestId: REQUEST_ID, pollSecret: `${SECRET.slice(1)}=` }],
    ['a secret that is a list', { requestId: REQUEST_ID, pollSecret: [SECRET] }],
  ])('is refused as %s', (_form, pass) => {
    const error = refusal({ pass });
    expect(error.code).toBe('EXEC_CHANNEL_MALFORMED');
    expect(error.message).not.toContain(SECRET.slice(1));
  });

  it('is refused beside an approval, which is refused as null too', () => {
    const pass = { requestId: REQUEST_ID, pollSecret: SECRET };
    const approval = { challenge: 'c', nonce: 'n' };
    expect(open({ approval }).approval).toEqual(approval);
    expect(refusal({ approval, pass }).code).toBe('EXEC_CHANNEL_MALFORMED');
    expect(refusal({ approval: null, pass }).code).toBe('EXEC_CHANNEL_MALFORMED');
    expect(refusal({ approval: null }).code).toBe('EXEC_CHANNEL_MALFORMED');
  });
});

const BEARER = 'rdt_leg_token';
/** The step key a run's descriptor is keyed under (AP17); its rotation is another version. */
const STEP_KEY = { configId: 'cfg-1', configKeyVersion: 2, key: new Uint8Array(32).fill(5) };
const DESTRUCTIVE = {
  pathKey: 'repo delete',
  params: { force: true },
  positionals: { ref: 'app:t1' },
};

async function approvedRun() {
  const digest = (
    await describeRun(
      { pathKey: 'repo delete', severity: 'destructive', positionals: [], options: [] },
      { ...DESTRUCTIVE, requestId: 'r-1' },
      STEP_KEY
    )
  ).digest;
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const attestation = await signApprovalAttestation(
    {
      challenge,
      userId: 'u-1',
      orgId: CTX.orgId,
      sessionId: CTX.sessionId,
      expiresAt: Date.now() + APPROVAL_ATTESTATION_TTL_MS,
    },
    BEARER
  );
  return { digest, nonce, challenge, attestation };
}

describe('approval binding (Design E3)', () => {
  it('verifies an approval for the request it was given for', async () => {
    const { digest, nonce, challenge, attestation } = await approvedRun();
    await expect(
      verifySealedApproval({
        approval: { challenge, nonce },
        attestation,
        digest,
        bearer: BEARER,
        userId: 'u-1',
        orgId: CTX.orgId,
        sessionId: CTX.sessionId,
        now: Date.now(),
      })
    ).resolves.toBe(true);
  });

  it('refuses a request swapped after the approval', async () => {
    const { nonce, challenge, attestation } = await approvedRun();
    const swapped = (
      await describeRun(
        { pathKey: 'repo delete', severity: 'destructive', positionals: [], options: [] },
        {
          pathKey: 'repo delete',
          params: { force: true },
          positionals: { ref: 'prod' },
          requestId: 'r-1',
        },
        STEP_KEY
      )
    ).digest;
    expect(
      await refusal(
        verifySealedApproval({
          approval: { challenge, nonce },
          attestation,
          digest: swapped,
          bearer: BEARER,
          userId: 'u-1',
          orgId: CTX.orgId,
          sessionId: CTX.sessionId,
          now: Date.now(),
        })
      )
    ).toBe('EXEC_APPROVAL_UNBOUND');
  });

  it('refuses an attestation without an approval, an approval without one, and a forged one', async () => {
    const { digest, nonce, challenge, attestation } = await approvedRun();
    const base = {
      digest,
      bearer: BEARER,
      userId: 'u-1',
      orgId: CTX.orgId,
      sessionId: CTX.sessionId,
      now: Date.now(),
    };
    expect(await refusal(verifySealedApproval({ ...base, approval: undefined, attestation }))).toBe(
      'EXEC_APPROVAL_UNBOUND'
    );
    expect(
      await refusal(
        verifySealedApproval({
          ...base,
          approval: { challenge, nonce },
          attestation: undefined,
        })
      )
    ).toBe('EXEC_APPROVAL_UNBOUND');
    expect(
      await refusal(
        verifySealedApproval({
          ...base,
          bearer: 'another-leg',
          approval: { challenge, nonce },
          attestation,
        })
      )
    ).toBe('EXEC_APPROVAL_ATTESTATION_INVALID');
    expect(
      await verifySealedApproval({
        ...base,
        approval: undefined,
        attestation: undefined,
      })
    ).toBe(false);
  });

  it('refuses an attestation for another session, user or an expired one', async () => {
    const { challenge, attestation } = await approvedRun();
    const expected = {
      challenge,
      userId: 'u-1',
      orgId: CTX.orgId,
      sessionId: CTX.sessionId,
      now: Date.now(),
    };
    await expect(verifyApprovalAttestation(attestation, BEARER, expected)).resolves.toMatchObject({
      challenge,
    });
    for (const wrong of [
      { ...expected, sessionId: 'other' },
      { ...expected, userId: 'u-2' },
      { ...expected, now: Date.now() + APPROVAL_ATTESTATION_TTL_MS + 1 },
    ]) {
      expect(await refusal(verifyApprovalAttestation(attestation, BEARER, wrong))).toBe(
        'EXEC_APPROVAL_ATTESTATION_INVALID'
      );
    }
  });

  it('the challenge depends on the digest and the nonce', async () => {
    const nonce = newApprovalNonce();
    const a = toBase64Url(await approvalChallenge('a'.repeat(64), nonce));
    expect(toBase64Url(await approvalChallenge('a'.repeat(64), nonce))).toBe(a);
    expect(toBase64Url(await approvalChallenge('b'.repeat(64), nonce))).not.toBe(a);
    expect(toBase64Url(await approvalChallenge('a'.repeat(64), newApprovalNonce()))).not.toBe(a);
  });
});

describe('run descriptor', () => {
  const entry = getCommand('repo delete');

  it('round-trips through its header and verifies against the sealed request', async () => {
    if (!entry) throw new Error('repo delete is not in the contract');
    const request = {
      pathKey: 'repo delete',
      requestId: 'r-9',
      params: {},
      positionals: { ref: 'app' },
    };
    const descriptor = await describeRun(entry, request, STEP_KEY);
    expect(descriptor.grand).toBe(true);
    // The run row's target travels in clear: the resource names, never a parameter value.
    expect(descriptor.target).toEqual({ ref: 'app' });
    expect(decodeRunDescriptor(encodeRunDescriptor(descriptor))).toEqual(descriptor);
    await expect(verifyRunDescriptor(descriptor, entry, request, STEP_KEY)).resolves.toEqual(
      descriptor
    );
  });

  it('refuses a descriptor that lies about its run', async () => {
    if (!entry) throw new Error('repo delete is not in the contract');
    const request = {
      pathKey: 'repo delete',
      requestId: 'r-9',
      params: {},
      positionals: { ref: 'app' },
    };
    const honest = await describeRun(entry, request, STEP_KEY);
    for (const lie of [
      { ...honest, grand: false },
      { ...honest, preview: true },
      { ...honest, requestId: 'r-10' },
      { ...honest, pathKey: 'repo up' },
      { ...honest, digest: '0'.repeat(64) },
      { ...honest, target: { ref: 'other' } },
      { ...honest, target: {} },
      { ...honest, target: { ref: 'app', machine: 'm1' } },
    ]) {
      expect(await refusal(verifyRunDescriptor(lie, entry, request, STEP_KEY))).toBe(
        'EXEC_RUN_DESCRIPTOR_MISMATCH'
      );
    }
    expect(await refusal(verifyRunDescriptor(null, entry, request, STEP_KEY))).toBe(
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
    expect(decodeRunDescriptor('garbage')).toBeNull();
  });

  it('keeps every parameter value out of the target, sensitive or not', async () => {
    if (!entry) throw new Error('repo delete is not in the contract');
    const descriptor = await describeRun(
      entry,
      {
        pathKey: 'repo delete',
        requestId: 'r-9',
        params: {
          force: true,
          password: 'hunter2-secret',
          note: 'plain-note-value',
        },
        positionals: { ref: 'app' },
      },
      STEP_KEY
    );
    expect(descriptor.target).toEqual({ ref: 'app' });
    const wire = JSON.stringify(descriptor);
    expect(wire).not.toContain('hunter2-secret');
    expect(wire).not.toContain('plain-note-value');
  });

  it('refuses a header whose target carries a __proto__ key, as string or array', () => {
    const header = (json: string) => toBase64Url(new TextEncoder().encode(json));
    const base =
      '"pathKey":"repo delete","requestId":"r-9","digest":"' +
      'a'.repeat(64) +
      '","keyRef":{"configId":"cfg-1","configKeyVersion":2},"preview":false,"grand":true';
    expect(decodeRunDescriptor(header(`{${base},"target":{"ref":"app"}}`))).not.toBeNull();
    expect(decodeRunDescriptor(header(`{${base},"target":{"__proto__":"x"}}`))).toBeNull();
    expect(decodeRunDescriptor(header(`{${base},"target":{"__proto__":["x"]}}`))).toBeNull();
  });

  it('refuses a header whose target is missing, malformed or out of bounds', async () => {
    if (!entry) throw new Error('repo delete is not in the contract');
    const honest = await describeRun(
      entry,
      {
        pathKey: 'repo delete',
        requestId: 'r-9',
        params: {},
        positionals: { ref: 'app' },
      },
      STEP_KEY
    );
    const header = (value: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
    const untargeted = omitKey(honest, 'target');
    expect(decodeRunDescriptor(header(untargeted))).toBeNull();
    expect(decodeRunDescriptor(header({ ...honest, target: ['app'] }))).toBeNull();
    expect(decodeRunDescriptor(header({ ...honest, target: { ref: 7 } }))).toBeNull();
    expect(decodeRunDescriptor(header({ ...honest, target: { ref: 'x'.repeat(513) } }))).toBeNull();
    expect(decodeRunDescriptor(header({ ...honest, target: { refs: ['a', 'b'] } }))).toEqual({
      ...honest,
      target: { refs: ['a', 'b'] },
    });
    expect(decodeRunDescriptor(header(omitKey(honest, 'keyRef')))).toBeNull();
    expect(decodeRunDescriptor(header({ ...honest, keyRef: { configId: 'cfg-1' } }))).toBeNull();
  });

  it('keys its digest under the step key and refuses a descriptor of another key (AP17)', async () => {
    if (!entry) throw new Error('repo delete is not in the contract');
    const request = {
      pathKey: 'repo delete',
      requestId: 'r-9',
      params: { note: 'weak-secret' },
      positionals: { ref: 'app' },
    };
    const honest = await describeRun(entry, request, STEP_KEY);
    expect(honest.keyRef).toEqual({ configId: 'cfg-1', configKeyVersion: 2 });
    const otherKey = { ...STEP_KEY, key: new Uint8Array(32).fill(6) };
    expect((await describeRun(entry, request, otherKey)).digest).not.toBe(honest.digest);
    // A rotation of the content key since the approval: the slice names version 3, the descriptor 2.
    const rotated = { ...STEP_KEY, configKeyVersion: 3 };
    expect(await refusal(verifyRunDescriptor(honest, entry, request, rotated))).toBe(
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
    // Same ref, another key: the recomputed digest differs.
    expect(await refusal(verifyRunDescriptor(honest, entry, request, otherKey))).toBe(
      'EXEC_RUN_DESCRIPTOR_MISMATCH'
    );
  });
});

describe('a run that gives a password', () => {
  const PASSWORD = 'correct horse battery 7391';
  const entry = {
    positionals: [{ name: 'name' }],
    options: [
      { long: 'ip', valueTaking: true },
      { long: 'host-key', valueTaking: true },
      { long: 'password', valueTaking: true, sensitive: true },
    ],
    reversibility: {
      permitKind: {
        grand: 'click',
        fork: 'click',
        when: { condition: 'first-login', tier: 'tap' },
      },
    },
  } as unknown as Parameters<typeof describeRun>[0];
  const request = (params: Record<string, unknown>) => ({
    pathKey: 'machine add',
    requestId: 'r1',
    params: { ip: '203.0.113.7', 'host-key': 'SHA256:abc', ...params },
    positionals: { name: 'web' },
  });
  const describe1 = (params: Record<string, unknown>) =>
    describeRun(entry, request(params), STEP_KEY);

  it('digests that a password was given, never which one', async () => {
    const one = await describe1({ password: PASSWORD });
    const other = await describe1({ password: 'another one' });
    const none = await describe1({});
    expect(one.digest).toBe(other.digest);
    expect(one.digest).not.toBe(none.digest);
    expect(JSON.stringify(one)).not.toContain(PASSWORD);
    // Everything else stays bound: another address or fingerprint is another run.
    expect((await describe1({ password: PASSWORD, ip: '203.0.113.8' })).digest).not.toBe(
      one.digest
    );
    const otherKey = await describe1({ password: PASSWORD, 'host-key': 'SHA256:xyz' });
    expect(otherKey.digest).not.toBe(one.digest);
  });

  it('is a first login, and the executor refuses a descriptor that hides it', async () => {
    const honest = await describe1({ password: PASSWORD });
    expect(honest.firstLogin).toBe(true);
    expect((await describe1({})).firstLogin).toBe(false);
    expect((await describe1({ password: '' })).firstLogin).toBe(false);
    const read = decodeRunDescriptor(encodeRunDescriptor(honest));
    expect(read).toEqual(honest);
    const opened = request({ password: PASSWORD });
    await expect(verifyRunDescriptor(read, entry, opened, STEP_KEY)).resolves.toEqual(honest);
    const before: Partial<typeof honest> = { ...honest };
    delete before.firstLogin;
    const hidden = decodeRunDescriptor(encodeRunDescriptor(before as typeof honest));
    await expect(verifyRunDescriptor(hidden, entry, opened, STEP_KEY)).rejects.toThrow(
      'firstLogin'
    );
  });
});

describe('channel keys', () => {
  it('a key of one direction does not open the other', async () => {
    const { sealed, opened } = await grantedPair();
    const crossed: ExecChannelKeys = { c2e: opened.e2c, e2c: opened.c2e };
    const client = new ExecChannelClient(sealed.channel, CTX);
    const wrongExecutor = new ExecChannelExecutor(crossed, CTX);
    expect(await refusal(wrongExecutor.openRequest(await client.sealRequest(text('x'))))).toBe(
      'EXEC_CHANNEL_TAMPERED'
    );
  });
});
