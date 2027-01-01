/** What a child process prints belongs to the request that started it, and on a computer to rdc's own streams. */
import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { childOutput, passOnOutput } from '../child-output.js';
import {
  type CommandRequestContext,
  createOutputState,
  joinStdout,
  runInRequestContext,
} from '../request-context.js';

const context = (): CommandRequestContext => ({
  output: createOutputState(),
  stdout: [],
  stderr: [],
});

const runChild = (stdout: 'stdout' | 'stderr') =>
  new Promise<void>((resolve, reject) => {
    const child = spawn('sh', ['-c', 'echo out; echo err >&2'], {
      stdio: ['ignore', childOutput(stdout), childOutput('stderr')],
    });
    passOnOutput(child, stdout);
    child.on('error', reject);
    child.on('close', () => resolve());
  });

describe('the output of a child process', () => {
  const terminal = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  afterEach(() => {
    vi.restoreAllMocks();
    if (terminal) Object.defineProperty(process.stdout, 'isTTY', terminal);
    else Reflect.deleteProperty(process.stdout, 'isTTY');
  });

  it('lands in the request inside a dispatch, and never on the streams of the server', async () => {
    const out = vi.spyOn(process.stdout, 'write');
    const err = vi.spyOn(process.stderr, 'write');
    const ctx = context();
    await runInRequestContext(ctx, () => runChild('stdout'));
    expect(Buffer.from(joinStdout(ctx.stdout).bytes ?? []).toString()).toBe('out\n');
    expect(ctx.stderr.join('')).toBe('err\n');
    expect(out).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });

  it('keeps both streams of a build on stderr', async () => {
    const ctx = context();
    await runInRequestContext(ctx, () => runChild('stderr'));
    expect(ctx.stdout).toEqual([]);
    expect(ctx.stderr.join('')).toContain('out\n');
  });

  it('gives the child the terminal of a person, but not the terminal of a server', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    expect(childOutput('stdout')).toBe(1);
    await runInRequestContext(context(), () => {
      expect(childOutput('stdout')).toBe('pipe');
      return Promise.resolve();
    });
  });
});
