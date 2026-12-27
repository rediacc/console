/** The license of an app whose folder is another one after a merge, a promote, a pull or a push is issued again, and a failure is a word. */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  machine: '',
  scan: [] as object[],
  issue: vi.fn(),
  release: vi.fn(),
  warned: [] as string[],
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: object) => (params ? `${key}:${JSON.stringify(params)}` : key),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { warn: (line: string) => void h.warned.push(line) },
}));
vi.mock('../../services/account/license-machine.js', () => ({
  DEFAULT_DATASTORE: WK_DATASTORE_PATH,
  scanRemoteRepoLicenses: () => Promise.resolve(h.scan),
}));
vi.mock('../../services/account/license.js', () => ({ refreshRepoLicenseIdentity: h.issue }));
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: (name: string) => {
      h.machine = name;
      return Promise.resolve({ machine: {}, sshPrivateKey: 'k', sftp: {}, release: h.release });
    },
  },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([
        { name: 'shop:latest', config: { repositoryGuid: 'shop-guid', grandGuid: 'shop-guid' } },
        { name: 'shop:test', config: { repositoryGuid: 'fork-guid', grandGuid: 'shop-guid' } },
      ]),
  },
}));

import { JOB_PLANS } from '../../services/jobs/plans.js';
import { getStepDefinition, resolveStepHandler } from '../../services/jobs/steps.js';
import { outdatedIn } from '../repo-licence-outdated.js';

const HELD = {
  currentHardExpiresAt: '2027-01-01T00:00:00Z',
  datastoreId: 'd1',
  datastorePath: '/p',
};
const run = async (answer: object | string, params: object = { guid: 'shop-guid' }) => {
  const step = await resolveStepHandler('renewOutdatedLicence');
  const output =
    typeof answer === 'string' ? answer : `[x] start {a\n[x] ${JSON.stringify(answer)}\n`;
  await step({ machine: 'm1', params, output } as unknown as Parameters<typeof step>[0]);
};
const issued = () =>
  h.issue.mock.calls.map((call) => (call[3] as { repositoryGuid: string }).repositoryGuid);

beforeEach(() => {
  h.warned = [];
  h.scan = ['shop-guid', 'fork-guid'].map((repositoryGuid) => ({ repositoryGuid, ...HELD }));
  h.release.mockReset();
  h.issue.mockReset().mockResolvedValue(true);
});

describe('what the machine says', () => {
  it.each([
    ['a merge', { success: true, licence_outdated: true }],
    ['a pull', { pull_result: { licenceOutdated: true } }],
    ['a push', { push_result: { licenceOutdated: true } }],
  ])('%s names one app', (_what, answer) => {
    expect(outdatedIn(JSON.stringify(answer), 'shop-guid')).toEqual(['shop-guid']);
    // An answer over several lines is the same answer.
    expect(outdatedIn(JSON.stringify(answer, null, 2), 'shop-guid')).toEqual(['shop-guid']);
  });

  it.each([
    ['nothing of it', { success: true }],
    ['that it is not so', { licence_outdated: false, pull_result: { licenceOutdated: false } }],
    ['it in a form that rdc does not know', { licence_outdated: 'yes', push_result: null }],
    ['an empty list', { licence_outdated: [] }],
  ])('%s: no license is asked for', async (_what, answer) => {
    await run(answer);
    expect(h.issue).not.toHaveBeenCalled();
    expect(h.warned).toEqual([]);
  });

  it('no output at all is nothing', async () => {
    await run('');
    expect(h.issue).not.toHaveBeenCalled();
  });
});

describe('the license is issued again', () => {
  it('for both apps of a promote, each as what it is', async () => {
    await run({ licence_outdated: ['shop-guid', 'fork-guid'] }, {});
    expect(h.issue.mock.calls.map((call) => call[3])).toEqual([
      expect.objectContaining({
        repositoryGuid: 'shop-guid',
        kind: 'grand',
        grandGuid: 'shop-guid',
      }),
      expect.objectContaining({
        repositoryGuid: 'fork-guid',
        kind: 'fork',
        grandGuid: 'shop-guid',
      }),
    ]);
    expect(h.issue.mock.calls[0][3]).toMatchObject({ datastoreId: 'd1', datastoreMount: '/p' });
    expect(h.release).toHaveBeenCalledTimes(2);
  });

  it('on the other machine after a push, and on its own after the others', async () => {
    await run({ push_result: { licenceOutdated: true } }, { guid: 'shop-guid', target: 'm2' });
    expect([h.machine, h.issue.mock.calls[0][0]]).toEqual(['m2', 'm2']);
    await run({ licence_outdated: true });
    expect([h.machine, h.issue.mock.calls[1][0]]).toEqual(['m1', 'm1']);
  });

  it('not for an app that has no license there', async () => {
    h.scan = [{ repositoryGuid: 'shop-guid' }, { repositoryGuid: 'fork-guid', ...HELD }];
    await run({ push_result: { licenceOutdated: true } }, { guid: 'shop-guid', target: 'm2' });
    expect(h.issue).not.toHaveBeenCalled();
    expect(h.warned).toEqual([]);
  });
});

describe('a license that cannot be issued', () => {
  const word = (reason: string) =>
    `warnings.licenseIdentityRefreshFailed:${JSON.stringify({ machine: 'm1', reason })}`;

  it('is named with its reason, fails nothing, and the other app still gets its own', async () => {
    h.issue.mockRejectedValueOnce(new Error('no answer'));
    await run({ licence_outdated: ['shop-guid', 'fork-guid'] }, {});
    expect(h.warned).toEqual([word('no answer')]);
    expect(issued()).toEqual(['shop-guid', 'fork-guid']);
    expect(h.release).toHaveBeenCalledTimes(2);
  });

  it('is named without a sign-in as well', async () => {
    h.issue.mockResolvedValue(false);
    await run({ licence_outdated: true });
    expect(h.warned).toEqual([word('errors.subscription.activationFailed')]);
  });
});

describe('when it runs', () => {
  it('reads the answer, also when somebody sees the job later', () => {
    expect(getStepDefinition('renewOutdatedLicence')?.needsOutput).toBe(true);
  });

  it.each([
    ['repo promote', 'promoteStart'],
    ['repo pull', 'reportTransfer'],
    ['repo pull', 'pullDeploy'],
  ])('%s: before %s, which can start the app', (verb, start) => {
    const steps = JOB_PLANS[verb].steps ?? [];
    expect(steps.indexOf('renewOutdatedLicence')).toBeGreaterThanOrEqual(0);
    expect(steps.indexOf('renewOutdatedLicence')).toBeLessThan(steps.indexOf(start));
  });

  it.each(['repo merge', 'repo push'])('%s has it', (verb) => {
    expect(JOB_PLANS[verb].steps).toContain('renewOutdatedLicence');
  });
});
