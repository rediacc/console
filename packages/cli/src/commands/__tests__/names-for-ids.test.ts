/** Each place where an answer of the machine or of the account has an id: a person reads the name, and data keeps the id. */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOutputState, runInRequestContext } from '../../services/core/request-context.js';

const w = vi.hoisted(() => ({
  said: '',
  format: 'table',
  printed: [] as unknown[],
  answer: undefined as unknown,
  handlers: new Map<string, (ctx: unknown) => Promise<void>>(),
}));
const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const COPY = '33333333-3333-4333-8333-333333333333';
/** Has a name on the machine only. */
const LEFT = '77777777-7777-4777-8777-777777777777';

// The words of a machine are for a person: who asks is said here, and not by where the test runs.
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../i18n/index.js', async (original) => ({
  ...(await original<object>()),
  t: (key: string, about?: object) => `${key} ${JSON.stringify(about ?? {})}`,
}));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => {
    w.said += `${text}\n`;
  };
  return {
    outputService: {
      ...{ info: say, warn: say, error: say, success: say, report: say },
      ...{ found: vi.fn(), notChecked: vi.fn() },
      print: (data: unknown) => {
        w.printed.push(data);
        w.said += `${JSON.stringify(data)}\n`;
      },
      format: (data: unknown) => data,
      formatTable: (data: unknown) => JSON.stringify(data),
    },
  };
});
vi.mock('../../services/core/request-context.js', async (original) => ({
  ...(await original<object>()),
  setExitCode: vi.fn(),
  writeStdout: (text: string) => {
    w.said += text;
  },
  writeStderr: vi.fn(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepositoryGuidMap: () => Promise.resolve({ [SHOP]: 'shop:latest', [COPY]: 'shop:qa' }),
    listRepositories: () => Promise.resolve([]),
    getLocalMachine: () => Promise.resolve(undefined),
    getCurrent: () => Promise.resolve(null),
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  getOutputFormat: () => w.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/jobs/steps.js', async (original) => ({
  ...(await original<object>()),
  bindStepHandler: (name: string, handler: (ctx: unknown) => Promise<void>) => {
    w.handlers.set(name, handler);
  },
}));
vi.mock('../../services/executor/job-remote.js', async (original) => ({
  ...(await original<object>()),
  connectForJobs: () => Promise.resolve({ lease: { release: () => undefined } }),
  listJobs: () => Promise.resolve([w.answer]),
  readJobStatus: () => Promise.resolve(w.answer),
}));
vi.mock('../../services/account/account-client.js', async (original) => ({
  ...(await original<object>()),
  accountServerFetch: () => Promise.resolve(w.answer),
}));
vi.mock('../../services/account/free-license.js', async (original) => ({
  ...(await original<object>()),
  renewInstalledLicenses: () => Promise.resolve(w.answer),
}));
vi.mock('../../utils/spinner.js', () => ({
  withSpinner: (_text: string, work: () => Promise<unknown>) => work(),
  startSpinner: vi.fn(),
  stopSpinner: vi.fn(),
}));
vi.mock('../../services/backup/backup-retention.js', async (original) => ({
  ...(await original<object>()),
  hasAccountToken: () => true,
}));
vi.mock('../runs-elsewhere.js', () => ({ reportRunsElsewhere: () => Promise.resolve() }));
vi.mock('../../services/machine/machine-status.js', () => ({
  parseMachineStatus: () => w.answer,
}));

const { prepareNames } = await import('../../utils/names-at-hand.js');
const { registerJobCommands } = await import('../job.js');
const { registerBackupReconcile } = await import('../backup-reconcile.js');
const { reportReplication, withReplication } = await import('../backup-strategy-replication.js');
const { reportStartProblems } = await import('../lost-fork-marks.js');
const { routeSwitchLine } = await import('../repo-freeze.js');
const { printRepoStatusRecord } = await import('../repo.js');
const { reportDownAll, reportUpAll } = await import('../repo-up-all-result.js');
const { executeTokenFreeMachineRefresh } = await import('../subscription-token-free.js');
const { renderRepoLicenseTable } = await import('../subscription-repo-table.js');
const { createRepoNameResolver } = await import('../../utils/guid-resolver.js');
const { buildEnrichedJson } = await import('../machine/status.js');

beforeEach(() => {
  Object.assign(w, { said: '', format: 'table', printed: [], answer: undefined });
});

/** What was said has the name of the app, and its id nowhere. */
const saysName = (name = 'shop') => {
  expect(w.said).toContain(name);
  expect(w.said).not.toContain(SHOP);
  expect(w.said).not.toContain(COPY);
};

const command = async (register: (program: Command) => void, ...words: string[]) => {
  const program = new Command().exitOverride();
  register(program);
  await program.parseAsync(['node', 'rdc', ...words]);
};

describe('a job of the machine', () => {
  const status = { job_id: 'j1a2b-0123abcd', state: 'running', started_at: '2026-12-26T10:00:00Z' };

  it.each(['list', 'status'])('job %s', async (verb) => {
    w.answer = { ...status, repo_guid: SHOP };
    const words = verb === 'list' ? ['list'] : ['status', status.job_id];
    await command(registerJobCommands, 'job', ...words, '-m', 'm1');
    expect(w.said).toContain('"shop"');
    w.format = 'json';
    w.printed = [];
    await command(registerJobCommands, 'job', ...words, '-m', 'm1');
    const [data] = w.printed.flat() as Record<string, unknown>[];
    expect(data).toMatchObject({ repository: 'shop' });
    expect(Object.values(data)).toContain(SHOP);
  });

  it('job list has no app for a job of none', async () => {
    w.answer = status;
    await command(registerJobCommands, 'job', 'list', '-m', 'm1');
    expect(w.printed.flat()[0]).toMatchObject({ repo: '-' });
  });
});

describe('a connection that sees only a part of the config', () => {
  // `shop` is within the limits, and its copy lives on another machine.
  const family = (grand: string, machine: string, repositoryGuid: string) => ({
    ...{ grand, placement: { machine } },
    tags: { [grand]: { repositoryGuid } },
  });
  const repositories = { shop: family('latest', 'm1', SHOP), copy: family('qa', 'm2', COPY) };
  const limited = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    limits: { machines: ['m1'] },
    config: { config: { resources: { repositories } } },
  } as unknown as Parameters<typeof runInRequestContext>[0];
  const heard = async (format: string, answer: object, run: () => Promise<void>) => {
    Object.assign(w, { said: '', format, answer });
    await runInRequestContext(limited, run);
    return w.said;
  };
  const job = { job_id: 'j1a2b-0123abcd', state: 'running', repo_guid: SHOP };
  const reconciled = (lineageGuid: string) => ({
    lineages: [{ lineageGuid, skipped: 'leased' }],
    ...{ ledgerBytes: 1, bucketChunkBytes: 1, driftBytes: 0 },
  });
  const renewed = (repositoryGuid: string) => ({
    results: [{ repositoryGuid, outcome: 'renewed' }],
  });
  const reconcile = () => command(registerBackupReconcile, 'reconcile', '--check');
  const refresh = () => executeTokenFreeMachineRefresh({} as never);

  it.each<[string, object, () => Promise<void>]>([
    ['job list', job, () => command(registerJobCommands, 'job', 'list', '-m', 'm1')],
    [
      'job status',
      job,
      () => command(registerJobCommands, 'job', 'status', job.job_id, '-m', 'm1'),
    ],
    ['backup reconcile', reconciled(SHOP), reconcile],
    ['plan refresh', renewed(SHOP), refresh],
  ])('%s has the name of an app that it covers', async (_what, answer, run) => {
    for (const format of ['table', 'json']) {
      expect(await heard(format, answer, run), format).toContain('shop');
    }
  });

  it.each<[string, object, () => Promise<void>]>([
    ['backup reconcile', reconciled(COPY), reconcile],
    ['plan refresh', renewed(COPY), refresh],
  ])('%s has the id alone of any other app', async (_what, answer, run) => {
    for (const format of ['table', 'json']) {
      const said = await heard(format, answer, run);
      expect(said, format).toContain(COPY);
      expect(said, format).not.toContain('shop');
    }
  });
});

it('repo status: the record keeps the ids and has the name beside them', () => {
  printRepoStatusRecord(JSON.stringify({ name: SHOP, jobs: [{ repo_guid: SHOP }] }), 'shop');
  expect(w.printed[0]).toEqual({
    name: SHOP,
    repository: 'shop',
    jobs: [{ repo_guid: SHOP, repository: 'shop' }],
  });
});

describe('what the machine says of an app', () => {
  beforeEach(prepareNames);

  it('that did not start by itself', () => {
    const [start_error, record_error] = [`${COPY} is busy`, `${COPY} is cut`];
    const nameOf = () => 'app';
    reportStartProblems([{ name: 'g1', start_error }], nameOf);
    reportStartProblems([{ name: 'g2', record_error }], nameOf);
    expect(w.said).toContain('shop:qa is busy');
    expect(w.said).toContain('shop:qa is cut');
    saysName();
  });

  it('that did not start or stop with the others', async () => {
    const results = [{ name: SHOP, status: 'failed', error: `${COPY} serves for ${SHOP}` }];
    for (const report of [reportUpAll, reportDownAll]) {
      w.said = '';
      await report(JSON.stringify({ results }), 'm1');
      expect(w.said).toContain('shop:qa serves for shop');
      saysName();
    }
  });

  it('whose route goes to its fork, when renet has no name for them', () => {
    w.said = routeSwitchLine({ role: 'parent', parent_guid: SHOP, fork_guid: COPY });
    expect(w.said).toContain('"parent":"shop","fork":"shop:qa"');
  });
});

describe('what the account says of an app', () => {
  it('backup reconcile', async () => {
    const one = { lineageGuid: SHOP, skipped: 'leased' };
    w.answer = { lineages: [one], ledgerBytes: 1, bucketChunkBytes: 1, driftBytes: 0 };
    await command(registerBackupReconcile, 'reconcile', '--check');
    expect(w.said).toContain('"lineage":"shop"');
    expect(w.said).toContain('shop (leased)');
    saysName();
  });

  it('a replication that was not set', async () => {
    const strategy = {
      include: undefined,
      exclude: undefined,
      destinations: [{ name: 'd', mode: 'replicate', from: 'a', target: 'b' }],
    } as unknown as Parameters<typeof withReplication>[0];
    const failure = { lineageGuid: SHOP, target: 'b', reason: `no backup of ${COPY}` };
    await withReplication(strategy, () => {
      reportReplication({ done: 0, failures: [failure] } as never, 'registered');
      return Promise.resolve();
    });
    expect(w.said).toContain('"lineage":"shop"');
    saysName('no backup of shop:qa');
  });

  it('plan refresh without a login', async () => {
    const outcomes = ['renewed', 'skipped_fresh', 'refused'];
    w.answer = { results: outcomes.map((outcome) => ({ repositoryGuid: SHOP, outcome })) };
    await executeTokenFreeMachineRefresh({} as never);
    expect(w.said.match(/:"shop"/g)).toHaveLength(3);
    saysName();
  });
});

describe('machine status', () => {
  const show = (format: string, listing: object) => {
    Object.assign(w, { format, answer: listing });
    return w.handlers.get('renderMachineStatus')?.({ machine: 'm1', output: '{}', params: {} });
  };

  it('takes the name of the machine for an app that the config does not have', async () => {
    const listing = {
      repositories: [{ name: LEFT, repo_name: 'old:latest' }],
      services: { services: [{ service_name: 's', repository: LEFT }] },
      jobs: [{ job_id: 'j', repo_guid: LEFT }],
    };
    await show('table', listing);
    expect(w.said).toContain('"repository":"old"');
    expect(w.said).toContain('"repo":"old"');
    await show('json', listing);
    expect(w.printed.at(-1)).toMatchObject({
      services: [{ repository: 'old', repository_guid: LEFT }],
      jobs: [{ repo_guid: LEFT, repository: 'old' }],
    });
  });

  it('takes the name of the config when both have one', async () => {
    const listing = {
      repositories: [{ name: SHOP, repo_name: 'was:latest' }],
      services: { services: [{ service_name: 's', repository: SHOP }] },
    };
    await show('table', listing);
    expect(w.said).toContain('"repository":"shop"');
  });

  const REMEDY = 'To put it back, run on the machine: sudo renet repository resize --undo --name';

  it('says under its tables what needs a person, each app by its name', async () => {
    const at = '2026-12-26T10:00:00Z';
    await show('table', {
      repositories: [{ name: SHOP }],
      interrupted: [
        { guid: SHOP, operation: 'resize', text: `${SHOP} was cut off. ${REMEDY} ${SHOP}` },
        { guid: LEFT, repo_name: 'old', operation: 'merge', text: `${LEFT} was cut off.` },
      ],
      datastore_problems: [{ datastore: 'ds', problem: 'The datastore ds is not mounted.' }],
      docker_wait: { unit: 'docker.service', text: 'docker.service waits for its start' },
      transfers: {
        put_aside: [],
        push_refused: [{ name: COPY, datastore: '/d', since: at, last: at, why: 'used' }],
      },
      license_statuses: [
        { repositoryGuid: SHOP, status: 'valid', blockedBackup: { at, reason: 'expired' } },
      ],
    });
    const under = w.said.slice(w.said.indexOf('licenseBackupBlocked'));
    expect(under).toContain('"repositoryGuid":"shop"');
    expect(under).toContain('attentionSection');
    // In the command for the machine itself the id is right.
    expect(under).toContain(`shop was cut off. ${REMEDY} ${SHOP}\n`);
    expect(under).toContain('old was cut off.');
    expect(under).toContain('The datastore ds is not mounted.');
    expect(under).toContain('docker.service waits for its start');
    expect(under).toContain('Repository shop:qa: transfers to this machine have been refused');
  });

  it('has no such part when nothing needs a person, or an older renet says nothing of it', async () => {
    await show('table', { repositories: [], transfers: { put_aside: [], push_refused: [] } });
    await show('table', { repositories: [] });
    expect(w.said).not.toContain('attentionSection');
  });

  it('has the address of a fork as its routes have it', () => {
    const listing = {
      repositories: [{ name: SHOP }, { name: COPY, is_fork: true }, { name: LEFT }],
    } as unknown as Parameters<typeof buildEnrichedJson>[0];
    const nameOf = createRepoNameResolver({ [SHOP]: 'shop:latest', [COPY]: 'shop:qa' });
    const infra = { baseDomain: 'example.com' } as Parameters<typeof buildEnrichedJson>[2];
    const same = (guid: string) => guid;
    const { repositories } = buildEnrichedJson(
      ...([listing, undefined, infra, same, nameOf, undefined, 'm1'] as const)
    );
    expect((repositories as { url: string }[]).map(({ url }) => url)).toEqual([
      'https://*.shop.m1.example.com',
      'https://*-fork-qa.shop.m1.example.com',
      `https://*.${LEFT}.m1.example.com`,
    ]);
  });
});

it('plan status names the app, also where its backups are blocked', () => {
  const blockedBackup = { at: 't', reason: 'expired', message: 'm' };
  const entry = { repositoryGuid: SHOP, status: 'valid', blockedBackup };
  renderRepoLicenseTable('m1', [entry] as never, () => 'shop');
  expect(w.said.match(/"repositoryGuid":"shop"/g)).toHaveLength(2);
  saysName();
});
