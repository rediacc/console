import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { Client as SSHClient } from 'ssh2';
import { describe, expect, it } from 'vitest';
import { pipeExec } from '../sftp/exec.js';

type FakeChannel = PassThrough & { stderr: PassThrough; close: () => void };

function fakeChannel(): FakeChannel {
  const ch = new PassThrough({ emitClose: false }) as FakeChannel;
  ch.stderr = new PassThrough();
  ch.close = () => undefined;
  return ch;
}

function fakeSsh(channel: FakeChannel): SSHClient {
  const ssh = new EventEmitter() as unknown as SSHClient;
  (ssh as unknown as { exec: unknown }).exec = (
    _cmd: string,
    cb: (err: Error | undefined, ch: FakeChannel) => void
  ) => cb(undefined, channel);
  return ssh;
}

const tick = (): Promise<void> => new Promise((r) => setImmediate(r));

/** The destination records its stdin, and closes with `code` once stdin ended. */
function wireDst(dst: FakeChannel, code: number): Buffer[] {
  const got: Buffer[] = [];
  dst.on('data', (d: Buffer) => got.push(d));
  dst.on('finish', () => setImmediate(() => dst.emit('close', code)));
  return got;
}

/** The source closes with `code` right after its stdout ended, as ssh2 orders end before close. */
function closeSrcAfterEnd(src: FakeChannel, code: number): void {
  src.on('end', () => setImmediate(() => src.emit('close', code)));
}

describe('pipeExec', () => {
  it('passes bytes through chunk by chunk and reports both codes', async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    const got = wireDst(dst, 0);
    closeSrcAfterEnd(src, 0);
    const promise = pipeExec(fakeSsh(src), 'send', fakeSsh(dst), 'receive');
    await tick();
    const a = Buffer.alloc(1000, 1);
    const b = Buffer.alloc(500, 2);
    src.write(a);
    await tick();
    // Unbuffered: the first chunk is at the destination before the source ended.
    expect(Buffer.concat(got).length).toBe(1000);
    src.end(b);
    const res = await promise;
    expect(res).toEqual({ srcCode: 0, dstCode: 0, bytes: 1500 });
    expect(Buffer.concat(got).equals(Buffer.concat([a, b]))).toBe(true);
  });

  it('rejects naming the source when it exits non-zero', async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 0);
    closeSrcAfterEnd(src, 3);
    const promise = pipeExec(fakeSsh(src), 'send', fakeSsh(dst), 'receive');
    await tick();
    src.stderr.write('rbd: no such snap');
    await tick();
    src.end();
    await expect(promise).rejects.toThrow(/source exited with code 3: rbd: no such snap/);
  });

  it('rejects naming the destination when it exits non-zero', async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 5);
    closeSrcAfterEnd(src, 0);
    const promise = pipeExec(fakeSsh(src), 'send', fakeSsh(dst), 'receive');
    await tick();
    dst.stderr.write('import failed');
    await tick();
    src.end(Buffer.alloc(10));
    await expect(promise).rejects.toThrow(/destination exited with code 5: import failed/);
  });

  it('rejects when the source closes before its output ended', async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 0);
    const promise = pipeExec(fakeSsh(src), 'send', fakeSsh(dst), 'receive');
    await tick();
    src.write(Buffer.alloc(10));
    src.emit('close', 0);
    await expect(promise).rejects.toThrow(/source closed before its output ended/);
  });
});
