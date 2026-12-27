import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../services/core/request-context.js';

const m = vi.hoisted(() => ({ warn: vi.fn(), info: vi.fn(), listRepositories: vi.fn() }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars: Record<string, string>) =>
    `${key.split('.').at(-1)} ${vars.name} ${vars.parent}`,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { warn: m.warn, info: m.info },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { listRepositories: m.listRepositories },
}));

const { reportLineage, reportStartProblems } = await import('../lost-fork-marks.js');

const repo = (name: string, repositoryGuid: string, rest: object = {}) => ({
  name,
  config: { repositoryGuid, ...rest },
});
const lines = () => [...m.warn.mock.calls, ...m.info.mock.calls].map(([line]) => line);

beforeEach(() => {
  vi.clearAllMocks();
  m.listRepositories.mockResolvedValue([
    repo('shop:latest', 'g'),
    repo('shop:test', 'f', { grandGuid: 'g', parentGuid: 'g' }),
    repo('shop:old', 'r', { grandGuid: 'g', tag: 'old' }),
    repo('back:latest', 'a', { grandGuid: 'g', tag: 'latest' }),
  ]);
});

describe('what the config and the machine say about a repository', () => {
  it('names a fork that lost its mark, with its parent', async () => {
    await reportLineage([
      { guid: 'g', isFork: false },
      { guid: 'f', isFork: false },
    ]);
    expect(lines()).toEqual(['lostForkMark shop:test shop:latest']);
  });

  it('gives a connection with limits the id of an app that it does not cover', async () => {
    const at = (machine: string, repositoryGuid: string, tag: string) => ({
      ...{ grand: 'latest', placement: { machine }, tags: { [tag]: { repositoryGuid } } },
    });
    const config = { resources: { repositories: { shop: at('m1', 'g', 'latest') } } };
    const context = {
      ...{ output: createOutputState(), stdout: [], stderr: [], limits: { machines: ['m1'] } },
      config: createRequestConfigScope(config as unknown as RdcConfig),
    };
    await runInRequestContext(context, () =>
      reportLineage([
        { guid: 'f', isFork: false },
        { guid: 'x', isFork: true, lineage: 'unproven', grandGuid: 'a', name: 'other' },
      ])
    );
    expect(lines()).toEqual(['lostForkMark f shop:latest', 'unprovenFork x a']);
  });

  it('never calls a restored or uploaded copy a fork: it says what each reading means', async () => {
    await reportLineage([{ guid: 'r', isFork: false }]);
    await reportLineage([{ guid: 'r', isFork: true }]);
    expect(lines()).toEqual([
      'unclearFork shop:old shop:latest',
      'unclearOriginal shop:old shop:latest',
    ]);
  });

  it('names a repository that is only marked, whoever knows it, and a fork that is not sealed', async () => {
    const lineage = 'unproven';
    await reportLineage([
      { guid: 'r', isFork: true, lineage },
      { guid: 'x', isFork: true, lineage, grandGuid: 'g', name: 'other' },
      { guid: 'f', isFork: true, lineage },
    ]);
    expect(lines()).toEqual([
      'unprovenFork shop:old shop:latest',
      'unprovenFork other shop:latest',
      'lostForkMark shop:test shop:latest',
    ]);
  });

  it('asks nothing about an app under latest, and says when the machine holds it for a proven fork', async () => {
    await reportLineage([
      { guid: 'a', isFork: true },
      { guid: 'a', isFork: true, lineage: 'unproven' },
      { guid: 'a', isFork: false, lineage: 'original' },
    ]);
    expect(lines()).toEqual([]);
    await reportLineage([{ guid: 'a', isFork: true, lineage: 'fork', lineageBy: 'proven' }]);
    expect(lines()).toEqual(['unclearFork back:latest shop:latest']);
  });

  it('names a fork that nobody has ruled on, and who let it reach what', async () => {
    const fork = { guid: 'f', isFork: true, lineage: 'fork', lineageBy: 'proven' };
    const egressAdded = {
      'api.example.com': { by: 'client', as: 'dev', at: '2026-12-25T10:00:00Z' },
    };
    await reportLineage([
      { ...fork, workersBy: 'found-running' },
      { ...fork, workersBy: 'nobody' },
      { ...fork, workersBy: 'old-copy' },
      { ...fork, workersBy: 'person', egressAdded },
      { guid: 'g', isFork: false, lineage: 'original', workersBy: 'found-running' },
    ]);
    expect(lines()).toEqual([
      'unruledOpen shop:test shop:latest',
      'unruledSealed shop:test shop:latest',
      'unruledOldCopy shop:test shop:latest',
      'shop:test: addedByClient undefined undefined',
    ]);
  });

  it('does not call one open whose mailers are held back', async () => {
    await reportLineage([
      { guid: 'r', isFork: true, lineage: 'unproven', parked: true, egress: 'registry' },
    ]);
    expect(lines()).toEqual(['unprovenHeld shop:old shop:latest']);
  });

  it('stops asking about what a person has said', async () => {
    await reportLineage([
      { guid: 'r', isFork: false, lineage: 'original', lineageBy: 'person' },
      { guid: 'r', isFork: true, lineage: 'fork', lineageBy: 'person' },
    ]);
    expect(lines()).toEqual([]);
  });

  it('is silent where they agree or the config does not know the repository', async () => {
    await reportLineage([
      { guid: 'f', isFork: true },
      { guid: 'g', isFork: false },
      { guid: 'unknown', isFork: true },
    ]);
    expect(lines()).toEqual([]);
  });
});

describe('what does not start by itself', () => {
  it('is named with the reason, the failed start before the record', () => {
    reportStartProblems(
      [
        { name: 'g1', record_error: 'cut', start_error: 'refused', start_failures: 4 },
        { name: 'g2', record_error: 'cut' },
        { name: 'g3' },
      ],
      (guid) => `app-${guid}`
    );
    expect(lines().map((l) => l.split(' ').slice(0, 2))).toEqual([
      ['startFailed', 'app-g1'],
      ['recordUnreadable', 'app-g2'],
    ]);
  });
});
