import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CliRunner } from '../CliRunner';

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  spawnMock.mockImplementation(actual.spawn);
  return { ...actual, spawn: spawnMock };
});

/** A child whose stdin emits `code` as an error and which never exits by itself. */
function stdinFailingChild(code: string, message: string): unknown {
  const child = new EventEmitter() as EventEmitter & Record<string, unknown>;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const stdin = new EventEmitter() as EventEmitter & { end: (input: string) => void };
  stdin.end = () => {
    setImmediate(() => stdin.emit('error', Object.assign(new Error(message), { code })));
  };
  child.stdin = stdin;
  child.kill = vi.fn();
  return child;
}

const envOf = (runner: CliRunner): NodeJS.ProcessEnv =>
  (runner as unknown as { env: NodeJS.ProcessEnv }).env;

describe('CliRunner environment', () => {
  const saved = process.env.REDIACC_NO_PROVISION;
  afterEach(() => {
    if (saved === undefined) delete process.env.REDIACC_NO_PROVISION;
    else process.env.REDIACC_NO_PROVISION = saved;
  });

  it("carries REDIACC_NO_PROVISION '0' so a development build converges the machine renet", () => {
    process.env.REDIACC_NO_PROVISION = '1';
    expect(envOf(CliRunner.create()).REDIACC_NO_PROVISION).toBe('0');
  });

  it('lets options.env override REDIACC_NO_PROVISION (control)', () => {
    expect(
      envOf(CliRunner.create({ env: { REDIACC_NO_PROVISION: '1' } })).REDIACC_NO_PROVISION
    ).toBe('1');
  });
});

describe('CliRunner.runWithInput', () => {
  const savedBin = process.env.E2E_CLI_BIN;
  afterEach(() => {
    if (savedBin === undefined) delete process.env.E2E_CLI_BIN;
    else process.env.E2E_CLI_BIN = savedBin;
  });

  it('resolves with the exit code when the child exits without reading its stdin (EPIPE)', async () => {
    process.env.E2E_CLI_BIN = '/bin/false';
    const result = await CliRunner.create().runWithInput(['term'], 'k'.repeat(8 * 1024 * 1024));
    expect(result.code).toBe(1);
  });

  it('control: hands the input to a child that reads it', async () => {
    process.env.E2E_CLI_BIN = '/bin/cat';
    const result = await CliRunner.create().runWithInput([], 'key-material');
    expect(result.code).toBe(1); // cat rejects the --config argument it is handed
    expect(result.stderr).toContain('--config');
  });

  it('resolves code 1 and names the error when the stdin error is not EPIPE', async () => {
    process.env.E2E_CLI_BIN = '/bin/cat';
    let child: { kill: ReturnType<typeof vi.fn> } | undefined;
    spawnMock.mockImplementationOnce(() => {
      child = stdinFailingChild('EIO', 'write EIO on stdin') as { kill: ReturnType<typeof vi.fn> };
      return child;
    });
    const result = await CliRunner.create().runWithInput(['term'], 'key-material');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('write EIO on stdin');
    expect(child?.kill).toHaveBeenCalledTimes(1);
  });

  it('control: an EPIPE stdin error stays silent and leaves the exit code to close', async () => {
    process.env.E2E_CLI_BIN = '/bin/cat';
    let child: EventEmitter | undefined;
    spawnMock.mockImplementationOnce(() => {
      child = stdinFailingChild('EPIPE', 'write EPIPE') as EventEmitter;
      return child;
    });
    const pending = CliRunner.create().runWithInput(['term'], 'key-material');
    await new Promise((r) => setTimeout(r, 20));
    child?.emit('close', 3);
    const result = await pending;
    expect(result.code).toBe(3);
    expect(result.stderr).not.toContain('EPIPE');
    expect((child as unknown as { kill: ReturnType<typeof vi.fn> }).kill).not.toHaveBeenCalled();
  });
});

describe('CliRunner.initConfig', () => {
  const savedBin = process.env.E2E_CLI_BIN;
  afterEach(() => {
    if (savedBin === undefined) delete process.env.E2E_CLI_BIN;
    else process.env.E2E_CLI_BIN = savedBin;
  });

  // A stand-in CLI that prints its argv on stderr and exits 1, so initConfig throws with that argv in its message.
  const argvEcho = (): string => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'cli-runner-'));
    const bin = path.join(dir, 'echo-argv.sh');
    writeFileSync(bin, '#!/bin/sh\necho "ARGV:$*" >&2\nexit 1\n', { mode: 0o755 });
    return bin;
  };

  it('selects the config it creates, ahead of config init', async () => {
    process.env.E2E_CLI_BIN = argvEcho();
    const runner = CliRunner.create({ configName: 'e2e-probe' });
    await expect(runner.initConfig('/k')).rejects.toThrow(
      'ARGV:--config e2e-probe config init e2e-probe --ssh-key /k'
    );
  });

  it('control: run() still prefixes --config exactly once', async () => {
    process.env.E2E_CLI_BIN = argvEcho();
    const result = await CliRunner.create({ configName: 'e2e-probe' }).run(['machine', 'list']);
    expect(result.stderr).toContain('ARGV:--config e2e-probe machine list');
  });
});
