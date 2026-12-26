/**
 * `rdc repo exact-browse enable|disable|status` (PLAN-backup-toc-exact-opt-in X2): which renet function each verb runs
 * and with what, the refusal of a cluster repository, and the consent `enable` needs. The executor is a recording fake
 * behind the runCommandJob seam; the prompt is the real one, so the refusal without a terminal is the user's.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn().mockResolvedValue({ resources: { machines: {}, datastores: {} } }),
    getRepository: vi.fn().mockResolvedValue({ repositoryGuid: 'g-shop', credential: 'pw' }),
  },
}));
const target = vi.hoisted(() => ({ kubeCluster: undefined as string | undefined }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({
      name: ref,
      repoKey: `${ref}:latest`,
      machineName: 'm1',
      kubeCluster: target.kubeCluster,
    }),
}));
vi.mock('../../services/config/network-id-discovery.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(1),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../utils/guid-resolver.js', () => ({
  createGuidResolver: () => (guid: string) => (guid === 'g-shop' ? 'shop' : guid),
  loadGuidMap: vi.fn(async () => ({})),
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (e: unknown) => {
    throw e;
  },
}));

const { registerRepoExactBrowseCommand } = await import('../repo-exact-browse.js');
const { checkCommandRules } = await import('../../utils/command-rules.js');
const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const { outputService } = await import('../../services/core/output.js');
const { setOutputFormat } = await import('../../utils/errors.js');
const { renderLocalExecutionFailure } = await import('../../utils/local-execution-failures.js');

interface Executed {
  functionName: string;
  machineName?: string;
  params?: Record<string, unknown>;
  jobSteps?: { name: string }[];
}

const STATUS = {
  name: 'g-shop',
  enabled: true,
  keyActive: false,
  cryptsetupVersion: '2.7.0',
  cryptsetupOk: true,
  listingSource: 'mount',
};
const FINISHED = {
  success: true,
  exitCode: 0,
  durationMs: 5,
  state: 'succeeded' as const,
  jobId: 'job-1',
  attached: true,
};

let dir: string;
let executed: Executed[];
let answer: Record<string, unknown>;
const stdinTTY = process.stdin.isTTY;

beforeEach(() => {
  vi.clearAllMocks();
  target.kubeCluster = undefined;
  dir = mkdtempSync(join(tmpdir(), 'exact-browse-'));
  const store = new TicketStore('test', dir);
  executed = [];
  answer = { ...FINISHED, stdout: JSON.stringify(STATUS) };
  setCommandJobDeps({
    executor: () => ({
      execute: (options) => {
        executed.push(options as unknown as Executed);
        return Promise.resolve(answer as never);
      },
    }),
    store: () => store,
    stepDeps: () =>
      Promise.resolve({
        observer: { configName: 'test' },
        warn: () => undefined,
        claim: ({ steps }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }),
  });
});

afterEach(() => {
  setCommandJobDeps();
  setOutputFormat('table');
  rmSync(dir, { recursive: true, force: true });
  Object.defineProperty(process.stdin, 'isTTY', { value: stdinTTY, configurable: true });
  process.exitCode = undefined;
});

async function run(...argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  program.configureOutput({ writeErr: () => undefined });
  program.hook('preAction', (_root, action) => checkCommandRules(action));
  const repo = program.command('repo');
  registerRepoExactBrowseCommand(repo);
  await program.parseAsync(['repo', 'exact-browse', ...argv], { from: 'user' });
}

const texts = (fn: unknown): string[] =>
  vi.mocked(fn as (text: string) => void).mock.calls.map(([text]) => text);

describe('repo exact-browse: dispatch and params per verb', () => {
  it.each([
    ['enable', ['enable', 'shop', '--yes'], 'repository_exact_browse_enable'],
    ['disable', ['disable', 'shop'], 'repository_exact_browse_disable'],
    ['status', ['status', 'shop'], 'repository_exact_browse_status'],
  ])('%s <ref> is one job for the repository on its machine', async (_verb, argv, fn) => {
    await run(...argv);

    expect(executed.map((o) => [o.functionName, o.machineName, o.params])).toEqual([
      [fn, 'm1', { repository: 'shop:latest' }],
    ]);
    expect(executed[0].jobSteps?.map((s) => s.name)).toEqual(['renderExactBrowse']);
  });

  it.each([
    ['disable', { repositories: [STATUS], failed: 0 }, 'repository_exact_browse_disable_all'],
    ['status', [STATUS], 'repository_exact_browse_status'],
  ])('%s -m covers the whole machine and names no repository', async (verb, payload, fn) => {
    answer = { ...FINISHED, stdout: JSON.stringify(payload) };
    await run(verb, '-m', 'm2');

    expect(executed.map((o) => [o.functionName, o.machineName, o.params])).toEqual([
      [fn, 'm2', {}],
    ]);
    const rows = vi.mocked(outputService.print).mock.calls[0][0] as { repository: string }[];
    expect(rows.map((r) => r.repository)).toEqual(['shop']);
  });

  it.each(['disable', 'status'])('%s with neither a ref nor -m runs nothing', async (verb) => {
    await expect(run(verb)).rejects.toThrow('errors.rules.');
    expect(executed).toEqual([]);
  });

  it.each(['disable', 'status'])('%s with both a ref and -m runs nothing', async (verb) => {
    await expect(run(verb, 'shop', '-m', 'm2')).rejects.toThrow('errors.rules.');
    expect(executed).toEqual([]);
  });

  it('enable has no machine-wide form: each repository is opted in by name', async () => {
    await expect(run('enable', '-m', 'm2', '--yes')).rejects.toThrow();
    expect(executed).toEqual([]);
  });
});

describe('repo exact-browse: cluster refusal', () => {
  it.each([
    ['enable', ['enable', 'shop', '--yes']],
    ['disable', ['disable', 'shop']],
    ['status', ['status', 'shop']],
  ])('%s refuses a repository placed on a cluster', async (_verb, argv) => {
    target.kubeCluster = 'k1';
    await expect(run(...argv)).rejects.toThrow(
      'errors.cluster.dockerOnlyVerb:{"verb":"exact-browse"}'
    );
    expect(executed).toEqual([]);
  });
});

describe('repo exact-browse enable: the trade-off and the consent', () => {
  it('refuses without a terminal and without --yes, before any job', async () => {
    Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
    const written: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`exit ${String(code)}`);
    });
    try {
      await expect(run('enable', 'shop')).rejects.toThrow(/^exit [1-9]/);
    } finally {
      exit.mockRestore();
      vi.mocked(process.stderr.write).mockRestore();
    }
    expect(written.join('')).toContain('--yes');
    expect(executed).toEqual([]);
  });

  it('prints the trade-off before the job, with --yes too', async () => {
    await run('enable', 'shop', '--yes');
    expect(texts(outputService.warn)).toEqual([
      'commands.repo.exactBrowse.enable.tradeOff',
      'commands.repo.exactBrowse.enable.lockdown',
    ]);
  });
});

describe('repo exact-browse: what the answer says', () => {
  it('enable says the change starts at the next mount while no key is linked', async () => {
    await run('enable', 'shop', '--yes');
    expect(texts(outputService.info)).toContain(
      'commands.repo.exactBrowse.enable.nextMount:{"repository":"shop"}'
    );
  });

  it('control: enable says nothing about a mount when the key is already linked', async () => {
    answer = { ...FINISHED, stdout: JSON.stringify({ ...STATUS, keyActive: true }) };
    await run('enable', 'shop', '--yes');
    expect(texts(outputService.info).join('\n')).not.toContain('nextMount');
  });

  it('-o json prints the record renet answered with, under the repository name', async () => {
    setOutputFormat('json');
    await run('status', 'shop');
    expect(outputService.print).toHaveBeenCalledExactlyOnceWith(
      { repository: 'shop', guid: 'g-shop', ...withoutName(STATUS) },
      'json'
    );
  });

  it('status -m with no opted-in repository says so', async () => {
    answer = { ...FINISHED, stdout: '[]' };
    await run('status', '-m', 'm2');
    expect(outputService.print).not.toHaveBeenCalled();
    expect(texts(outputService.info)).toContain('commands.repo.exactBrowse.empty:{"machine":"m2"}');
  });

  it('a disable whose key survives fails and prints no record', async () => {
    answer = { ...FINISHED, success: false, exitCode: 1, state: 'failed', stdout: '' };
    await run('disable', 'shop');
    expect(renderLocalExecutionFailure).toHaveBeenCalledTimes(1);
    expect(outputService.print).not.toHaveBeenCalled();
  });
});

function withoutName(status: typeof STATUS): Omit<typeof STATUS, 'name'> {
  const rest: Partial<typeof STATUS> = { ...status };
  delete rest.name;
  return rest as Omit<typeof STATUS, 'name'>;
}
