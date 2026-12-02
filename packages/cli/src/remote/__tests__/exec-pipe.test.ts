import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { Client as SSHClient } from "ssh2";
import { describe, expect, it, vi } from "vitest";
import { pipeExec } from "../sftp/exec.js";

type FakeChannel = PassThrough & {
  stderr: PassThrough;
  close: ReturnType<typeof vi.fn>;
};

function fakeChannel(): FakeChannel {
  const ch = new PassThrough({ emitClose: false }) as FakeChannel;
  ch.stderr = new PassThrough();
  ch.close = vi.fn();
  return ch;
}

function fakeSsh(channel: FakeChannel): SSHClient {
  const ssh = new EventEmitter() as unknown as SSHClient;
  (ssh as unknown as { exec: unknown }).exec = (
    _cmd: string,
    cb: (err: Error | undefined, ch: FakeChannel) => void,
  ) => cb(undefined, channel);
  return ssh;
}

const tick = (): Promise<void> => new Promise((r) => setImmediate(r));

/** The destination records its stdin, and closes with `code` once stdin ended. */
function wireDst(dst: FakeChannel, code: number): Buffer[] {
  const got: Buffer[] = [];
  dst.on("data", (d: Buffer) => got.push(d));
  dst.on("finish", () => setImmediate(() => dst.emit("close", code)));
  return got;
}

/** The source closes with `code` right after its stdout ended, as ssh2 orders end before close. */
function closeSrcAfterEnd(src: FakeChannel, code: number): void {
  src.on("end", () => setImmediate(() => src.emit("close", code)));
}

describe("pipeExec", () => {
  it("passes bytes through chunk by chunk and reports both codes", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    const got = wireDst(dst, 0);
    closeSrcAfterEnd(src, 0);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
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

  it("rejects naming the source when it exits non-zero", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 0);
    closeSrcAfterEnd(src, 3);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    src.stderr.write("rbd: no such snap");
    await tick();
    src.end();
    await expect(promise).rejects.toThrow(
      /source exited with code 3: rbd: no such snap/,
    );
  });

  it("rejects naming the destination when it exits non-zero", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 5);
    closeSrcAfterEnd(src, 0);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    dst.stderr.write("import failed");
    await tick();
    src.end(Buffer.alloc(10));
    await expect(promise).rejects.toThrow(
      /destination exited with code 5: import failed/,
    );
  });

  it("rejects when the source closes before its output ended", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 0);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    src.write(Buffer.alloc(10));
    src.emit("close", 0);
    await expect(promise).rejects.toThrow(
      /source closed before its output ended/,
    );
  });

  it("rejects naming the signal when the source is killed after its output ended", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 0);
    src.on("end", () => setImmediate(() => src.emit("close", null, "KILL")));
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    src.end(Buffer.alloc(10));
    await expect(promise).rejects.toThrow(/source was killed by signal KILL/);
  });

  it("rejects when the destination is killed by a signal", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    dst.on("finish", () => setImmediate(() => dst.emit("close", null, "TERM")));
    closeSrcAfterEnd(src, 0);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    src.end();
    await expect(promise).rejects.toThrow(
      /destination was killed by signal TERM/,
    );
  });

  it("closes the source channel when the destination fails mid-transfer", async () => {
    const src = fakeChannel();
    const dst = fakeChannel();
    wireDst(dst, 5);
    const promise = pipeExec(fakeSsh(src), "send", fakeSsh(dst), "receive");
    await tick();
    dst.emit("close", 5);
    await expect(promise).rejects.toThrow(/destination exited with code 5/);
    expect(src.close).toHaveBeenCalledTimes(1);
  });

  it("closes the source channel when the destination cannot be opened", async () => {
    const src = fakeChannel();
    const dstSsh = new EventEmitter() as unknown as SSHClient;
    (dstSsh as unknown as { exec: unknown }).exec = (
      _c: string,
      cb: (e: Error) => void,
    ) => cb(new Error("no session"));
    await expect(
      pipeExec(fakeSsh(src), "send", dstSsh, "receive"),
    ).rejects.toThrow(/Failed to execute command: no session/);
    expect(src.close).toHaveBeenCalledTimes(1);
  });
});
