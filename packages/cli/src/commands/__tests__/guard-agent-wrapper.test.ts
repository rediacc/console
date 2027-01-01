/**
 * GR17 (PLAN-sma-guardrails, R18): an agent's free-form shell command that only
 * wraps a read with a dedicated rdc command is refused before dispatch, naming
 * that command. `term connect -c` judges the command as a repository shell runs
 * it; `repo exec` judges it inside the container, where file readers read the
 * container's own files. A human run reaches the dispatcher unchanged, and an
 * opaque command is never refused on a guess (dedicated.ts).
 */

import { createHash } from 'node:crypto';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions } from '../../services/executor/types.js';

/** Thrown by the first step after the guards, so reaching it proves the command was let through. */
const REACHED = 'REACHED_DISPATCH';

const execute = vi.fn((_options: ExecuteOptions) =>
  Promise.resolve({ success: true, exitCode: 0, allSteps: [] as never[] })
);

vi.mock('../../utils/process-ancestry.js', () => ({
  isAgentByAncestry: () => false,
  isOverrideLegitimate: () => false,
  overrideOrigin: () => 'agent',
  _resetAncestryCache: () => undefined,
  OVERRIDE_VAR_GRAND: 'REDIACC_ALLOW_GRAND_REPO',
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({ repoKey: ref, machineName: 'm1', kubeCluster: undefined }),
  resolveConnectTarget: (ref: string) =>
    Promise.resolve({
      kind: 'repo',
      repoKey: ref,
      machineName: 'm1',
      label: 'm1',
      kubeCluster: undefined,
    }),
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(() => Promise.resolve()),
  CMD: { REPO_EXEC: 'repo exec', TERM_CONNECT: 'term connect' },
}));
vi.mock('../../remote/utils/stale-temp.js', () => ({ sweepStaleTermTempFiles: () => undefined }));
vi.mock('../../services/repo/repo-key.js', () => ({ requireRepoKey: () => Promise.resolve() }));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () => Promise.reject(new Error(REACHED)),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn() },
}));

const handleError = vi.fn();
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (e: unknown) => handleError(e),
}));

import { _resetCache } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { registerRepoContainerCommands } from '../repo-container.js';
import { registerTermCommands } from '../term.js';

const AGENT_VARS = [
  'REDIACC_AGENT',
  'CLAUDECODE',
  'GEMINI_CLI',
  'COPILOT_CLI',
  'CURSOR_TRACE_ID',
  'REDIACC_DRILL_RAW_READ',
] as const;
const saved: Record<string, string | undefined> = {};

function setAgent(on: boolean): void {
  for (const v of AGENT_VARS) delete process.env[v];
  if (on) process.env.REDIACC_AGENT = '1';
  _resetCache();
}

async function term(argv: string[]): Promise<void> {
  const program = new Command('rdc');
  program.exitOverride();
  registerTermCommands(program);
  await program.parseAsync(['node', 'rdc', 'term', 'connect', ...argv]);
}

async function repo(argv: string[]): Promise<void> {
  const r = new Command('repo');
  r.exitOverride();
  registerRepoContainerCommands(r);
  await r.parseAsync(['node', 'repo', ...argv]);
}

/** The one error handed to handleError, or undefined. */
function caught(): unknown {
  expect(handleError).toHaveBeenCalledTimes(1);
  return handleError.mock.calls[0]?.[0];
}

beforeEach(() => {
  for (const v of AGENT_VARS) saved[v] = process.env[v];
  execute.mockClear();
  handleError.mockClear();
  process.exitCode = undefined;
});

afterEach(() => {
  for (const v of AGENT_VARS) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
  _resetCache();
});

describe('term connect -c', () => {
  it('refuses an agent command that wraps a repository file read, naming rdc repo cat', async () => {
    setAgent(true);
    await term(['shop:t1', '-c', 'cat docker-compose.yml']);
    const err = caught();
    expect(err).toBeInstanceOf(ValidationError);
    const message = (err as Error).message;
    expect(message).toContain('"cat"');
    expect(message).toContain('rdc repo cat <ref> --remote-file docker-compose.yml');
    expect(message).not.toContain('errors.agent.');
    expect(message).not.toContain(REACHED);
  });

  it('refuses a wrapper hidden behind sh -c', async () => {
    setAgent(true);
    await term(['shop:t1', '-c', "sh -c 'cat Rediaccfile'"]);
    expect((caught() as Error).message).toContain('rdc repo cat <ref> --remote-file Rediaccfile');
  });

  it('lets a human run the same command through to the dispatcher', async () => {
    setAgent(false);
    await term(['shop:t1', '-c', 'cat docker-compose.yml']);
    expect((caught() as Error).message).toBe(REACHED);
  });

  it('lets an agent command with no dedicated equivalent through', async () => {
    setAgent(true);
    await term(['shop:t1', '-c', 'cat /etc/os-release']);
    expect((caught() as Error).message).toBe(REACHED);
  });

  it('lets an opaque agent command through: never refused on a guess', async () => {
    setAgent(true);
    await term(['shop:t1', '-c', 'bash script.sh']);
    expect((caught() as Error).message).toBe(REACHED);
  });
});

describe('repo exec', () => {
  it('refuses an agent command that wraps a container log read, naming rdc repo logs', async () => {
    setAgent(true);
    await repo(['exec', 'shop:t1', '--', 'docker', 'logs', 'app']);
    const err = caught();
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as Error).message).toContain('rdc repo logs <ref> --container app');
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    'docker logs app',
    'docker logs app | tail -5',
    'sudo docker logs app',
    'cd /tmp && docker logs app',
    'sh -c "docker logs app"',
  ])('refuses the line "%s" as one word as well as behind sh -c', async (line) => {
    setAgent(true);
    for (const words of [[line], ['sh', '-c', line]]) {
      handleError.mockClear();
      await repo(['exec', 'shop:t1', '--', ...words]);
      expect((caught() as Error).message).toContain('rdc repo logs <ref> --container app');
    }
    expect(execute).not.toHaveBeenCalled();
  });

  it('judges file reads in the container context: the container reads its own files', async () => {
    setAgent(true);
    await repo(['exec', 'shop:t1', '-c', 'web', '--', 'cat', 'docker-compose.yml']);
    expect(handleError).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalled();
  });

  it('lets a human run a wrapper through to the dispatcher', async () => {
    setAgent(false);
    await repo(['exec', 'shop:t1', '--', 'docker', 'logs', 'app']);
    expect(handleError).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalled();
  });

  it('lets an opaque agent command through', async () => {
    setAgent(true);
    await repo(['exec', 'shop:t1', '-c', 'web', '--', 'bash', 'script.sh']);
    expect(handleError).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalled();
  });
});

describe('the drill harness marker: one named raw read, never a blanket bypass', () => {
  // vm:check vmc-12071538-d68932 (2026-12-07): V1.3 proves a repository session can run `docker ps`, so the raw read is the point; the harness names that one command by its sha256 in REDIACC_DRILL_RAW_READ.
  const digest = (cmd: string) => createHash('sha256').update(cmd).digest('hex');

  it('refuses a planted raw docker read in an agent session (the control)', async () => {
    setAgent(true);
    await term(['shop:t1', '-c', 'docker ps']);
    const err = caught();
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as Error).message).toContain('rdc machine status --containers');
  });

  it('lets the one command the marker names through', async () => {
    setAgent(true);
    process.env.REDIACC_DRILL_RAW_READ = digest('docker ps');
    await term(['shop:t1', '-c', 'docker ps']);
    expect((caught() as Error).message).toBe(REACHED);
  });

  it('refuses any other command under the same marker', async () => {
    setAgent(true);
    process.env.REDIACC_DRILL_RAW_READ = digest('docker ps');
    await term(['shop:t1', '-c', 'docker logs web']);
    expect((caught() as Error).message).toContain('rdc repo logs <ref> --container web');
  });

  it('refuses under a marker that is not a digest of the command', async () => {
    setAgent(true);
    for (const value of ['1', '*', 'docker ps', digest('docker ps').toUpperCase()]) {
      handleError.mockClear();
      process.env.REDIACC_DRILL_RAW_READ = value;
      await term(['shop:t1', '-c', 'docker ps']);
      expect((caught() as Error).message).toContain('rdc machine status --containers');
    }
  });

  it('applies to repo exec the same way', async () => {
    setAgent(true);
    const cmd = "'docker' 'logs' 'app'";
    process.env.REDIACC_DRILL_RAW_READ = digest('docker logs app');
    await repo(['exec', 'shop:t1', '--', 'docker', 'logs', 'app']);
    expect((caught() as Error).message).toContain('rdc repo logs');
    handleError.mockClear();
    process.env.REDIACC_DRILL_RAW_READ = digest(cmd);
    await repo(['exec', 'shop:t1', '--', 'docker', 'logs', 'app']);
    expect(handleError).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalled();
  });
});
