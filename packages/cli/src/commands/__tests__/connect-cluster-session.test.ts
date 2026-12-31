/**
 * The session of a repository in a cluster is a shell of the machine: it passes the check of the repository and that of the machine, and says on stderr what it is.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  judged: [] as string[],
  errors: [] as string[],
  said: '',
  machineRefuses: false,
  opens: false,
}));
vi.mock('../../services/repo/repo-key.js', () => ({ requireRepoKey: () => Promise.resolve() }));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  writeStderr: (text: string) => {
    h.said += text;
  },
}));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: () =>
    h.opens ? Promise.resolve({ environment: {} }) : Promise.reject(new Error('connected')),
}));
vi.mock('../../services/cluster/cluster-target.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  applyClusterConnectionContext: (_details: object, cluster: string, namespace?: string) => {
    throw new Error(`kubectl at ${cluster}/${namespace}`);
  },
}));
vi.mock('../../utils/repo-target.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveConnectTarget: (target: string) => {
    const at = { machineName: 'm1', label: 'm1' };
    if (target === 'm1') return Promise.resolve({ kind: 'place', ...at });
    const repo = { kind: 'repo', repoKey: `${target}:t1`, repoName: target, tag: 't1', ...at };
    return Promise.resolve(target === 'pod' ? { ...repo, kubeCluster: 'prod' } : repo);
  },
}));
vi.mock('../../utils/command-policy.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  enforceResolvedTarget: (_command: string, target: { ref: string }) => {
    h.judged.push(target.ref);
    return Promise.resolve();
  },
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  assertAgentMachineAccess: (machine: string) => {
    h.judged.push(machine);
    return h.machineRefuses ? Promise.reject(new Error('machine refused')) : Promise.resolve();
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (error: Error) => {
    h.errors.push(error.message);
  },
}));
vi.mock('../../remote/vscode/index.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  findVSCode: () => Promise.resolve({ path: 'code', isInsiders: false }),
  isRemoteSSHExtensionInstalled: () => Promise.resolve(true),
}));

import { configService } from '../../services/config/config-resources.js';
import { registerTermCommands } from '../term.js';
import { registerVSCodeCommands } from '../vscode.js';

const LINE = 'This session is a shell of the machine m1. Only kubectl is set to pod:t1.\n';

async function run(verb: string, target: string): Promise<void> {
  const program = new Command().exitOverride();
  registerTermCommands(program);
  registerVSCodeCommands(program);
  await program.parseAsync([verb, 'connect', target], { from: 'user' });
}

beforeEach(() => {
  Object.assign(h, { judged: [], errors: [], said: '', machineRefuses: false, opens: false });
});

describe.each(['term', 'vscode'])('%s connect', (verb) => {
  it('judges a repository in a cluster as a repository and as the machine', async () => {
    await run(verb, 'pod');
    expect(h.judged).toEqual(['pod:t1', 'm1']);
    expect(h.errors).toEqual(['connected']);
    expect(h.said.split(LINE)).toHaveLength(2);
  });

  it('sets kubectl to the namespace of the app, which is its GUID', async () => {
    const guid = '11111111-1111-4111-8111-111111111111';
    vi.spyOn(configService, 'getRepository').mockResolvedValue({ repositoryGuid: guid });
    h.opens = true;
    await run(verb, 'pod');
    expect(h.errors).toEqual([`kubectl at prod/${guid}`]);
  });

  it('opens nothing when the machine is refused', async () => {
    h.machineRefuses = true;
    await run(verb, 'pod');
    expect(h.errors).toEqual(['machine refused']);
    expect(h.said).not.toContain(LINE);
  });

  it('judges another repository as one, and a machine as one', async () => {
    h.machineRefuses = true;
    await run(verb, 'shop');
    expect(h).toMatchObject({ judged: ['shop:t1'], errors: ['connected'] });
    expect(h.said).not.toContain('shell of the machine');
    await run(verb, 'm1');
    expect(h).toMatchObject({
      judged: ['shop:t1', 'm1'],
      errors: ['connected', 'machine refused'],
    });
  });
});
