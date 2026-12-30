import type { RdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../services/core/request-context.js';

/** `repo own-port`: the answers and the refusals of the machine as its contract names them, and who may give a kept number away. */
const GONE = '260f0a05-1111-4222-8333-444455556666';
const OWN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-1111-4111-8111-222222222222';

const h = vi.hoisted(() => ({
  agent: false,
  format: 'table',
  answer: true,
  questions: [] as string[],
  said: [] as string[],
  printed: [] as unknown[],
  calls: [] as { functionName: string; params: object; datastore?: string }[],
  results: [] as object[],
  failures: [] as { error?: string; errorCode?: string; data?: object }[],
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({
      name: ref,
      repoKey: ref,
      machineName: 'm1',
      ...(ref === 'kube' && { kubeCluster: 'lab' }),
    }),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve('/mnt/other'),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (request: (typeof h.calls)[number]) => {
      h.calls.push(request);
      return Promise.resolve(h.results.shift());
    },
  }),
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => h.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askInPerson: (question: string) => {
    h.questions.push(question);
    return Promise.resolve(h.answer);
  },
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: (failure: (typeof h.failures)[number]) => h.failures.push(failure),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  getOutputFormat: () => h.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => void h.said.push(text);
  return {
    outputService: {
      ...{ info: say, warn: say, success: say },
      print: (data: unknown) => h.printed.push(data),
    },
  };
});

const { registerRepoOwnPortCommand } = await import('../repo-own-port.js');
const ownPort = async (...argv: string[]) => {
  const repo = new Command('repo').exitOverride();
  registerRepoOwnPortCommand(repo);
  await repo.parseAsync(['own-port', ...argv], { from: 'user' });
};

const given = (more: object = {}) => ({
  success: true,
  exitCode: 0,
  stdout: JSON.stringify({
    ...{ port: 25, protocol: 'tcp', service: 'mail', before: 10_025, hadBy: null },
    ...more,
  }),
});
const refused = (code: string, more: object = {}) => ({
  success: false,
  exitCode: 1,
  stdout: '',
  stderr: JSON.stringify({ code, message: 'words of the machine', ...more }),
});
const HAD = { guid: GONE, name: 'old', until: '2027-01-02T10:15:00Z' };

beforeEach(() => {
  Object.assign(h, {
    ...{ agent: false, format: 'table', answer: true },
    ...{ questions: [], said: [], printed: [], calls: [], results: [], failures: [] },
  });
});

describe('repo own-port', () => {
  it('asks the machine in the datastore of the app, and says who has to change the number', async () => {
    h.results = [given()];
    await ownPort('mail', '--port', '25');
    expect(h.calls).toMatchObject([
      {
        functionName: 'repository_own_port',
        machineName: 'm1',
        datastore: '/mnt/other',
        params: { repository: 'mail', port: 25, protocol: 'tcp' },
      },
    ]);
    expect(h.calls[0].params).not.toHaveProperty('take_reserved');
    expect(h.said.join('\n')).toContain('gets port 25 on "m1" for its service mail');
    expect(h.said.join('\n')).toContain('Whoever connects to 10025 now has to change it to 25');
  });

  it('a UDP port, and the answer as data', async () => {
    h.format = 'json';
    h.results = [given({ port: 53, protocol: 'udp', service: 'dns', before: 53 })];
    await ownPort('dns', '--port', '53', '--udp');
    expect(h.calls[0].params).toMatchObject({ port: 53, protocol: 'udp' });
    expect(h.printed).toEqual([
      {
        ...{ repository: 'dns', machine: 'm1', port: 53, protocol: 'udp', service: 'dns' },
        ...{ before: 53, hadBy: null },
      },
    ]);
    expect(h.said.join()).not.toContain('has to change');
  });

  it('a number that a deleted app keeps goes after a person has read whose it is', async () => {
    h.results = [refused('reserved', { hadBy: HAD }), given({ hadBy: HAD })];
    await ownPort('mail', '--port', '25');
    expect(h.questions).toHaveLength(1);
    expect(h.questions[0]).toMatch(/"old".*2027-01-02.*comes back at another port/);
    expect(h.calls.map((call) => call.params)).toEqual([
      { repository: 'mail', port: 25, protocol: 'tcp' },
      { repository: 'mail', port: 25, protocol: 'tcp', take_reserved: true },
    ]);
    expect(h.said.join()).toContain('was kept for the deleted "old"');
  });

  it('a no asks the machine nothing more', async () => {
    h.answer = false;
    h.results = [refused('reserved', { hadBy: { guid: GONE, name: null } })];
    await ownPort('mail', '--port', '25');
    expect(h.questions[0]).toContain(GONE);
    expect(h.questions[0]).toContain('an end that is not counted yet');
    expect(h.calls).toHaveLength(1);
  });

  it('an AI is refused there, and nobody is asked', async () => {
    h.agent = true;
    h.results = [refused('reserved', { hadBy: HAD })];
    const refusal = await ownPort('mail', '--port', '25').catch((error: unknown) => error);
    expect(h.questions).toEqual([]);
    expect(h.calls).toHaveLength(1);
    expect(refusal).toMatchObject({
      ...{ code: 'reserved', exitCode: 1, forPerson: true },
      message: expect.stringContaining('Only a person at a terminal can give it away'),
      data: expect.objectContaining({ hadBy: HAD }),
    });
    expect(refusal).not.toMatchObject({ message: expect.stringContaining('take') });
  });

  it.each([
    ['in_use', { hadBy: { guid: GONE, name: 'shop' } }, 'belongs to "shop"'],
    ['in_use', { hadBy: { guid: null, name: null } }, 'belongs to "an app without a name"'],
    ['no_entry_point', {}, 'does not open port 25'],
    ['not_wanted', { wanted: [{ port: 53, protocol: 'udp' }] }, 'It asks for: 53/udp'],
    ['not_wanted', {}, 'nor for any other one'],
    ['already_own', {}, 'served at port 25 already'],
    ['is_a_fork', {}, 'is a fork'],
    ['not_found', {}, 'is not on "m1"'],
    ['router_silent', {}, 'cannot be read'],
    ['a_later_code', {}, 'words of the machine'],
  ])('%s %j is said in a sentence, with the facts as data', async (code, more, words) => {
    h.results = [refused(code, more)];
    await ownPort('mail', '--port', '25');
    expect(h.failures).toMatchObject([{ errorCode: code, data: { code, ...more } }]);
    expect(h.failures[0].error).toContain(words);
    expect(h.questions).toEqual([]);
    expect(h.said).toEqual([]);
  });

  it.each([
    ['another app of the config', OTHER, null],
    ['an app that the config does not have', GONE, null],
    ['one of its own apps', OWN, 'shop'],
  ])(
    'a connection with limits hears the number of %s, and the name only of its own',
    async (_, guid, name) => {
      const repositories = Object.fromEntries(
        Object.entries({ shop: OWN, bank: OTHER }).map(([app, repositoryGuid]) => [
          app,
          {
            ...{ grand: 'latest', placement: { machine: app === 'shop' ? 'm1' : 'm2' } },
            tags: { latest: { repositoryGuid } },
          },
        ])
      );
      const config = { resources: { machines: { m1: {}, m2: {} }, repositories } };
      const context = {
        ...{ output: createOutputState(), stdout: [], stderr: [], limits: { machines: ['m1'] } },
        config: createRequestConfigScope(config as unknown as RdcConfig),
      };
      const planted = { guid, name: guid === OWN ? 'shop' : 'cellar' };
      h.results = [refused('in_use', { hadBy: planted }), given({ hadBy: planted })];
      await runInRequestContext(context, async () => {
        await ownPort('mail', '--port', '25');
        h.format = 'json';
        await ownPort('mail', '--port', '25');
      });
      expect(h.failures).toMatchObject([{ data: { hadBy: { guid, name } } }]);
      expect(h.printed).toMatchObject([{ hadBy: { guid, name } }]);
      expect(h.failures[0].error).toContain(name ?? guid);
      expect(JSON.stringify([h.failures, h.printed, h.said])).not.toContain('cellar');
    }
  );

  it('an older engine: nothing was changed, and the way to bring it up to date', async () => {
    h.results = [{ success: false, exitCode: 1, error: 'unknown function: repository_own_port' }];
    await expect(ownPort('mail', '--port', '25')).rejects.toMatchObject({
      message: expect.stringContaining('Nothing was changed'),
      next: { options: [{ run: 'rdc machine setup m1' }] },
    });
  });

  it('an answer about another port proves nothing', async () => {
    h.results = [given({ port: 26 })];
    await ownPort('mail', '--port', '25');
    expect(h.failures).toHaveLength(1);
    expect(h.said).toEqual([]);
  });

  it.each(['0', '65536', '-1', '25x', ''])(
    '%j is no port, and no machine is asked',
    async (port) => {
      await expect(ownPort('mail', `--port=${port}`)).rejects.toThrow('is no port');
      expect(h.calls).toEqual([]);
    }
  );

  it('is for apps with Docker', async () => {
    await expect(ownPort('kube', '--port', '25')).rejects.toThrow();
    expect(h.calls).toEqual([]);
  });
});
