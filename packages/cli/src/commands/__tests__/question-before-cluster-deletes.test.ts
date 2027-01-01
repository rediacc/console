/** `cluster evict` and `repo replicate remove` say what goes and what stays, and ask before the first change. */

import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  /** The answer of the person; undefined leaves the question to the real code. */
  answer: undefined as boolean | undefined,
  questions: [] as string[],
  removed: [] as string[],
  set: undefined as unknown,
}));

vi.mock('../../utils/prompt.js', async (original) => {
  const real = await original<typeof import('../../utils/prompt.js')>();
  return {
    ...real,
    askConfirm: (question: string) => {
      mocks.questions.push(question);
      return mocks.answer === undefined ? real.askConfirm(question) : Promise.resolve(mocks.answer);
    },
  };
});
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../utils/command-policy.js', async (original) => ({
  ...(await original<typeof import('../../utils/command-policy.js')>()),
  enforceResolvedTarget: () => Promise.resolve(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({ repoKey: ref, kubeCluster: 'prod', datastore: 'ds-data' }),
}));
vi.mock('../../services/cluster/repo-replicate.js', async (original) => ({
  ...(await original<typeof import('../../services/cluster/repo-replicate.js')>()),
  replicaSetsOf: () => Promise.resolve(mocks.set ? [['shop-replicas', mocks.set]] : []),
}));
vi.mock('../../services/cluster/repo-replicate-ops.js', () => ({
  replicateRepo: () => Promise.resolve(),
  removeReplicaSet: (repository: string) => {
    mocks.removed.push(repository);
    return Promise.resolve();
  },
}));

import { configService } from '../../services/config/config-resources.js';
import { auditService } from '../../services/core/audit.js';
import { outputService } from '../../services/core/output.js';
import { localExecutorService } from '../../services/executor/local-executor.js';
import type { ClusterConfig, MachineConfig } from '../../types/index.js';
import { registerClusterCommands } from '../cluster/index.js';
import { registerRepoReplicateCommands } from '../repo-replicate.js';
import { installJobDeps } from './job-deps.js';

const tty = process.stdin.isTTY;
let restore: () => void;
let said = '';

beforeEach(() => {
  Object.assign(mocks, { answer: true, questions: [], removed: [], set: undefined });
  said = '';
  restore = installJobDeps((options) => localExecutorService.execute(options));
  vi.spyOn(outputService, 'info').mockImplementation((line) => void (said += `${line}\n`));
  vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
    said += String(line);
    return true;
  });
});
afterEach(() => {
  process.stdin.isTTY = tty;
  restore();
  vi.restoreAllMocks();
});

function noTerminal(): void {
  mocks.answer = undefined;
  process.stdin.isTTY = false;
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exit ${code}`);
  });
}

describe('repo replicate remove', () => {
  const set = {
    repo: 'shop',
    cluster: 'prod',
    snapshot: 's',
    replicas: ['w-1', 'w-2', 'w-1'].map((node, i) => ({ index: i + 1, fork: `f${i}`, node })),
  };
  const remove = async (...flags: string[]) => {
    const program = new Command().exitOverride();
    registerRepoReplicateCommands(program.command('repo'));
    await program.parseAsync(['repo', 'replicate', 'remove', 'shop', ...flags], { from: 'user' });
  };

  it('names the replicas, their machines and the snapshot, and says that the repository stays', async () => {
    mocks.set = set;
    await remove();
    expect(mocks.questions).toHaveLength(1);
    expect(mocks.questions[0]).toContain(
      '3 read replicas of "shop" in cluster "prod", on w-1, w-2'
    );
    expect(mocks.questions[0]).toMatch(/snapshot .* deleted\. "shop" itself stays/);
    expect(mocks.removed).toEqual(['shop']);
  });

  it('a no removes nothing', async () => {
    Object.assign(mocks, { set, answer: false });
    await remove();
    expect(mocks.removed).toEqual([]);
    expect(said).toContain('Cancelled');
  });

  it('without a terminal ends with code 2 and removes nothing', async () => {
    mocks.set = set;
    noTerminal();
    await expect(remove()).rejects.toThrow('exit 2');
    expect(mocks.removed).toEqual([]);
    expect(said).toContain('--yes');
  });

  it('asks nothing with -y, and nothing when there are no replicas', async () => {
    await remove();
    mocks.set = set;
    await remove('-y');
    expect(mocks.questions).toEqual([]);
    expect(mocks.removed).toEqual(['shop', 'shop']);
  });
});

describe('cluster evict', () => {
  const cluster: ClusterConfig = {
    provider: 'kvm',
    pools: [
      { name: 'cp', role: 'k8s-server', count: 1 },
      { name: 'w', role: 'k8s-agent', count: 1 },
    ],
  };
  const adopted: MachineConfig = {
    ...{ ip: '192.168.111.50', user: 'root' },
    cluster: { cluster: 'prod', pool: 'w' },
  };
  let calls: string[] = [];

  /** `held`: the datastore that the machine still mounts. `isGone`: the cluster is no longer in the config. */
  function stub({ held, isGone }: { held?: string; isGone?: boolean } = {}): void {
    calls = [];
    const config = createEmptyRdcConfig();
    config.resources = { machines: { adopted }, clusters: isGone ? {} : { prod: cluster } };
    if (held) config.state = { ...config.state, datastores: { [held]: { attachedTo: 'adopted' } } };
    vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
    vi.spyOn(configService, 'getCurrent').mockResolvedValue(config);
    vi.spyOn(configService, 'updateMachine').mockResolvedValue(undefined);
    vi.spyOn(configService, 'getLocalMachine').mockImplementation((name) =>
      Promise.resolve(name === 'adopted' ? adopted : { ip: '192.168.111.11', user: 'root' })
    );
    vi.spyOn(localExecutorService, 'execute').mockImplementation(({ functionName }) => {
      calls.push(functionName);
      return Promise.resolve({ success: true } as never);
    });
  }
  const evict = async (...flags: string[]) => {
    const program = new Command().exitOverride();
    registerClusterCommands(program);
    await program.parseAsync(['cluster', 'evict', 'adopted', ...flags], { from: 'user' });
  };

  it('names the machine, the cluster, what goes and what stays', async () => {
    stub();
    await evict();
    const [question] = mocks.questions;
    expect(question).toContain('"adopted" leaves the cluster "prod"');
    expect(question).toMatch(/software of the cluster on "adopted" is removed, with its keys/);
    expect(question).toContain('its own repositories and its datastores stay');
    expect(question).not.toContain('--force');
    expect(calls).toEqual(['kube_node_remove', 'kube_uninstall']);
  });

  it('a no sends nothing to any machine', async () => {
    stub();
    mocks.answer = false;
    await evict();
    expect(calls).toEqual([]);
    expect(said).toContain('Cancelled');
  });

  it('without a terminal ends with code 2 and sends nothing', async () => {
    stub();
    noTerminal();
    await expect(evict()).rejects.toThrow('exit 2');
    expect(calls).toEqual([]);
  });

  it('asks nothing with -y', async () => {
    stub();
    await evict('-y');
    expect(mocks.questions).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it('says what --force no longer checks, and names a datastore that is still mounted', async () => {
    stub({ held: 'ds-alpha' });
    await expect(evict()).rejects.toThrow(/still mounts datastore/);
    expect(mocks.questions).toEqual([]);
    await evict('--force');
    expect(mocks.questions[0]).toContain('With --force the machine is also taken out');
    expect(mocks.questions[0]).toContain('It still mounts ds-alpha.');
  });

  it('says it when only the machine itself is left to clean', async () => {
    stub({ isGone: true });
    await evict();
    expect(mocks.questions[0]).toContain('has no node on "adopted" any more');
    expect(calls).toEqual(['kube_uninstall']);
  });
});
