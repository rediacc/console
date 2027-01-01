import {
  ExecChannelClient,
  ExecChannelExecutor,
  type ExecRequestFrame,
  execChannelGrantDecrypt,
  execChannelGrantEncrypt,
  executorSessionBinding,
  SEALED_RESPONSE_CONTENT_TYPE,
  sealResponseStream,
} from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import { createSealedProxySession } from '../proxy-sealed-session.js';

const CTX = { sessionId: 'sess-1', orgId: 'org-1', target: 'dev' };
const text = (s: string) => new TextEncoder().encode(s);

async function sealedLines(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  return (await new Response(stream).text()).split('\n').filter(Boolean);
}

/** A session whose executor answers with the sealed lines, then `later` after the transport grace. */
async function sessionWith(later: boolean) {
  const keys = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const binding = executorSessionBinding(CTX);
  const sealed = await execChannelGrantEncrypt(keys.publicKey, binding);
  const executor = new ExecChannelExecutor(
    await execChannelGrantDecrypt(sealed.blob, keys.privateKey, binding),
    CTX
  );
  const client = new ExecChannelClient(sealed.channel, CTX);
  const fetchImpl = async (_url: string, init: RequestInit): Promise<Response> => {
    const { n } = await executor.openRequest(JSON.parse(init.body as string) as ExecRequestFrame);
    const lines = await sealedLines(
      sealResponseStream(
        executor,
        n,
        { status: 200, contentType: 'text/plain' },
        new Response('xy').body as ReadableStream<Uint8Array>
      )
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const line of lines) controller.enqueue(text(`${line}\n`));
        // Held open past the transport's grace, then a repeat of the last frame or a clean end.
        setTimeout(() => {
          if (later) controller.enqueue(text(`${lines[lines.length - 1]}\n`));
          else controller.close();
        }, 1000);
      },
    });
    return new Response(body, { headers: { 'content-type': SEALED_RESPONSE_CONTENT_TYPE } });
  };
  return createSealedProxySession(CTX.sessionId, client, fetchImpl);
}

async function run(later: boolean): Promise<string> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const session = await sessionWith(later);
    const answer = await session.send({
      url: 'http://executor/x',
      method: 'POST',
      body: '{}',
      executorPath: '/x',
      headers: {},
    });
    const outcome = new Response(answer.body).text().then(
      (value) => `ok:${value}`,
      (error: unknown) => `err:${(error as { code?: string }).code}`
    );
    let result: string | undefined;
    void outcome.then((value) => {
      result = value;
    });
    // Real stream reads interleave with the fake timers, so under a loaded machine one yield per
    // tick is too few: give the reader several macrotask turns each round and a bound of 400 rounds.
    for (let i = 0; i < 400 && result === undefined; i++) {
      await vi.advanceTimersByTimeAsync(200);
      for (let turn = 0; turn < 5; turn++) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    return result ?? 'hung';
  } finally {
    vi.useRealTimers();
  }
}

describe('sealed session body', () => {
  it('reports success when the sealed stream ends clean after the grace (control)', async () => {
    expect(await run(false)).toBe('ok:xy');
  });

  it('fails the call with EXEC_CHANNEL_GAP when a frame arrives after the grace', async () => {
    expect(await run(true)).toBe('err:EXEC_CHANNEL_GAP');
  });
});
