/**
 * What a connection with limits hears of a converge pass and of a restart of the services: of an app that it does not cover the id
 * and the state, and no name, and of no app a reason that the machine gives.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endSetup } from '../../../commands/machine/converge.js';
import '../../../commands/machine/restart-services.js';
import { _resetAgentEnvironment } from '../../../utils/agent-environment.js';
import { setCurrentOutputFormat } from '../../core/output-format.js';
import { lineWithinLimits } from '../../core/outside-names.js';
import {
  type CommandRequestContext,
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { resolveStepHandler } from '../../jobs/steps.js';
import { endingOfPass } from '../converge-ending.js';
import { convergeIfStale, parseConvergeReport, renderConvergeReport } from '../runtime-converge.js';

/** What m1 says of the networks of its apps. Undefined: its list cannot be read. */
const there = vi.hoisted(() => ({ rows: undefined as object[] | undefined }));
vi.mock('../../repo/repo-mount-check.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  listRepos: () =>
    there.rows ? Promise.resolve(there.rows) : Promise.reject(new Error('no list of ledger')),
}));

const SHOP = 'aaaaaaaa-0000-4000-8000-000000000001';
const BANK = 'bbbbbbbb-0000-4000-8000-000000000002';
const STRANGER = 'cccccccc-0000-4000-8000-000000000003';
const app = (repositoryGuid: string, machine: string) => ({
  grand: 'latest',
  placement: { machine },
  tags: { latest: { repositoryGuid, credential: 'key' } },
});
/** `bank` is on m1 by the machine, and on m2 by this config. `ledger` is on m1, and this config does not have it. */
const CONFIG = {
  resources: {
    machines: { m1: {}, m2: {} },
    repositories: { shop: app(SHOP, 'm1'), bank: app(BANK, 'm2') },
  },
  // On m1 the number of bank belongs to ledger.
  state: {
    repos: { shop: { latest: { networkId: 2816 } }, bank: { latest: { networkId: 2880 } } },
  },
} as unknown as RdcConfig;

const down = (guid: string, name: string, error: string) => ({
  ...{ guid, name, error, status: 'failed', network_id: 2816 },
});
const STDOUT = JSON.stringify({
  ...{ policy: 'epoch', runtime_epoch: 2, dry_run: false, aborted: true, error: 'ledger waits' },
  plan: [{ guid: STRANGER, name: 'ledger', action: 'converged', stale_reasons: ['no_stamp'] }],
  results: [
    down(SHOP, 'shop', 'a port that bank holds'),
    down(BANK, 'bank', 'bank ended with 3'),
    down(STRANGER, 'ledger', 'ledger ended with 4'),
  ],
  summary: { total: 3, converged: 0, would_converge: 0, skipped: 0, failed: 3, pending: 0 },
});

/** Everything that the connection hears of `work`: the JSON answer and the lines beside it. */
async function heard(work: () => Promise<unknown>, limits?: CommandRequestContext['limits']) {
  const context = {
    ...{ output: createOutputState(), stdout: [] as string[], stderr: [] as string[] },
    config: createRequestConfigScope(CONFIG),
    ...(limits && { limits }),
  };
  return await runInRequestContext(context, async () => {
    setCurrentOutputFormat('json');
    await work();
    // The lines leave a dispatch through this one (command-dispatch.ts).
    return {
      answer: context.stdout.join('\n'),
      lines: lineWithinLimits(context.stderr.join('\n')),
    };
  });
}

/** The end of `machine setup`, from what the machine has answered. */
async function setupEnds(): Promise<void> {
  const report = parseConvergeReport(STDOUT);
  if (!report) throw new Error('no report');
  renderConvergeReport(report, 'm1');
  const ending = await endingOfPass('m1', report);
  if (ending) endSetup('m1', ending, true);
}

/** `machine converge -o json` of a pass that failed. */
async function convergeEnds(output = STDOUT): Promise<void> {
  const settle = await resolveStepHandler('settleConvergeFailed');
  await settle({
    ...{ jobId: 'j1', machine: 'm1', params: {}, state: 'failed', finishedAt: '' },
    ...{ output, exitCode: 1, own: true },
  } as unknown as Parameters<typeof settle>[0]);
}

afterEach(() => setCurrentOutputFormat('table'));

const M1 = { machines: ['m1'] };
const NOT_SAID = 'the reason is not given to this connection';

describe('the end of machine setup within limits', () => {
  it('names the app that is covered with its command, and no other one', async () => {
    const { answer, lines } = await heard(setupEnds, M1);
    expect(`${answer}${lines}`).not.toMatch(/bank|ledger/);
    const [error] = (JSON.parse(answer) as { errors: { code: string; message: string }[] }).errors;
    expect(error.code).toBe('APP_NOT_BACK');
    expect(error.message).toContain("the app 'shop' failed");
    expect(error.message).toContain(`the app '${STRANGER}' failed`);
    expect(answer).toContain('rdc repo up shop@m1');
    expect(answer.match(/rdc repo up/g)).toHaveLength(1);
    expect(error.message).toContain(NOT_SAID);
  });

  it('names each of them to a connection without limits', async () => {
    const { answer, lines } = await heard(setupEnds);
    for (const text of [answer, lines]) expect(text).toMatch(/bank[\s\S]*ledger/);
    expect(answer).toContain('rdc repo up bank@m1');
  });
});

describe('machine converge -o json within limits', () => {
  it('gives the row of an app that is covered whole, and of any other one the id and the state', async () => {
    const { answer, lines } = await heard(() => convergeEnds(), M1);
    expect(`${answer}${lines}`).not.toMatch(/bank|ledger/);
    const { data } = JSON.parse(answer) as { data: Record<string, unknown> };
    const state = { status: 'failed', network_id: 2816 };
    expect(data.results).toEqual([
      { ...state, guid: SHOP, name: 'shop', error: NOT_SAID },
      { ...state, guid: BANK },
      { ...state, guid: STRANGER },
    ]);
    expect(data.plan).toEqual([
      { guid: STRANGER, action: 'converged', stale_reasons: ['no_stamp'] },
    ]);
    expect(data).toMatchObject({ error: NOT_SAID });
  });

  it('gives no text of the machine, also when each app of the report is covered', async () => {
    const denial = { service: 'web', source: 'compose', field: 'Binds', tier: 'x' };
    const denials = [{ ...denial, message: 'ledger has the folder', kind: 'gate_refused' }];
    const output = JSON.stringify({
      ...(JSON.parse(STDOUT) as object),
      resume_command: 'renet runtime converge --datastore /mnt/ledger',
      plan: [{ guid: SHOP, name: 'shop', action: 'skipped', reason: 'busy', denials }],
      results: [{ ...down(SHOP, 'shop', 'ledger has the port'), denials }],
    });
    const { answer, lines } = await heard(() => convergeEnds(output), M1);
    expect(`${answer}${lines}`).not.toContain('ledger');
    const heardDenials = [{ ...denial, message: NOT_SAID, kind: 'gate_refused' }];
    expect((JSON.parse(answer) as { data: object }).data).toMatchObject({
      ...{ aborted: true, error: NOT_SAID },
      plan: [{ guid: SHOP, name: 'shop', reason: 'busy', denials: heardDenials }],
      results: [{ guid: SHOP, name: 'shop', error: NOT_SAID, denials: heardDenials }],
    });
  });

  it('gives an AI without limits the report without the command that restarts apps', () => {
    const output = JSON.stringify({
      ...(JSON.parse(STDOUT) as object),
      resume_command: 'renet runtime converge',
    });
    vi.stubEnv('REDIACC_AGENT', '1');
    _resetAgentEnvironment();
    try {
      const report = parseConvergeReport(output);
      expect(report).toEqual(JSON.parse(STDOUT));
    } finally {
      vi.unstubAllEnvs();
      _resetAgentEnvironment();
    }
  });

  it('leaves the report as it came without limits', async () => {
    const { answer } = await heard(() => convergeEnds());
    expect((JSON.parse(answer) as { data: object }).data).toEqual(JSON.parse(STDOUT));
  });
});

describe('the pass beside another command within limits', () => {
  const why = 'ledger holds the lock';
  const status = JSON.stringify({ stale: 1, repos: [] });
  it.each([
    ['whose status could not be read', () => Promise.reject(new Error(why))],
    ['that gave no report', () => Promise.resolve(status)],
  ])('gives no reason of a pass %s', async (_what, exec) => {
    const deps = {
      ...{ sftp: { exec }, remoteRenetPath: '/r', machineName: 'm1', datastore: '/d' },
      buildBaseVault: () => '{}',
      run: () => Promise.resolve({ success: false, stdout: '', error: why }),
      refreshRouter: () => Promise.resolve(false),
    };
    const pass = () => convergeIfStale(deps, { checkRuntime: true, routerRefreshDue: false });
    const limited = await heard(pass, M1);
    expect(limited.lines).toContain(NOT_SAID);
    expect(`${limited.answer}${limited.lines}`).not.toContain('ledger');
    expect((await heard(pass)).lines).toContain(why);
  });
});

const unit = (network: number) => `rediacc-docker-${network}.service`;
const HUB = 'rediacc-hub.service';
const daemon = (name: string, action: string, error: string) => ({
  ...{ pid: 7, unit: name, exe: '/usr/bin/renet', action, error },
});
const container = (name: string, id: string) => ({ id, name, state: 'exited', health: 'none' });
const RESTART = JSON.stringify({
  processes: [
    daemon(HUB, 'failed', 'ledger holds the port'),
    daemon(unit(2816), 'failed', 'shop waits for ledger'),
    daemon(unit(2880), 'failed', 'ledger is frozen'),
    daemon(unit(2944), 'stale', 'bank failed before'),
  ],
  error: 'ledger holds an older binary',
  repos: [
    {
      ...{ unit: unit(2816), network_id: 2816, healthy: false, error: 'shop waits for ledger' },
      containers: [container('shop-web', 'c1')],
    },
    {
      ...{ unit: unit(2880), network_id: 2880, healthy: false, error: 'ledger ended with 4' },
      containers: [container('ledger-web', 'c2')],
    },
  ],
});

/** `machine restart-services --json`, from what the machine has answered. */
async function restartEnds(): Promise<void> {
  const render = await resolveStepHandler('renderRestartServices');
  await render({
    ...{ jobId: 'j1', machine: 'm1', params: { json: true }, state: 'succeeded', finishedAt: '' },
    ...{ output: RESTART, exitCode: 0, own: true },
  } as unknown as Parameters<typeof render>[0]);
}

describe('machine restart-services within limits', () => {
  beforeEach(() => {
    there.rows = [
      { guid: SHOP, networkId: 2816 },
      { guid: STRANGER, networkId: 2880 },
    ];
  });

  it('gives the state of each unit, the names of the app that is covered, and no reason of the machine', async () => {
    const { answer, lines } = await heard(restartEnds, M1);
    expect(`${answer}${lines}`).not.toMatch(/bank|ledger/);
    const { success, data } = JSON.parse(answer) as {
      success: boolean;
      data: Record<string, unknown>;
    };
    expect(success).toBe(false);
    const row = (name: string) => ({ pid: 7, unit: name, exe: '/usr/bin/renet' });
    expect(data).toMatchObject({
      failed: [HUB, unit(2816), unit(2880)].map((name) => ({ ...row(name), error: NOT_SAID })),
      stale: [{ ...row(unit(2944)), reason: NOT_SAID }],
      error: NOT_SAID,
    });
    expect(data.repos).toEqual([
      {
        ...{ unit: unit(2816), networkId: 2816, healthy: false, error: NOT_SAID },
        containers: [container('shop-web', 'c1')],
      },
      {
        ...{ unit: unit(2880), networkId: 2880, healthy: false },
        containers: [container('c2', 'c2')],
      },
    ]);
  });

  it('names no container when the machine does not say whose the networks are', async () => {
    there.rows = undefined;
    const { answer, lines } = await heard(restartEnds, M1);
    expect(`${answer}${lines}`).not.toMatch(/bank|ledger|shop-web/);
    expect(answer).toContain(unit(2816));
  });

  it('takes no unit for that of an app with the same number on another machine', async () => {
    const { answer } = await heard(restartEnds, { machines: ['m1', 'm2'] });
    expect(answer).toContain('shop-web');
    expect(answer).not.toContain('ledger');
  });

  it('gives all of it without limits', async () => {
    const { answer } = await heard(restartEnds);
    for (const text of [
      'ledger is frozen',
      'ledger holds an older binary',
      'ledger-web',
      'bank failed',
    ]) {
      expect(answer).toContain(text);
    }
  });
});
