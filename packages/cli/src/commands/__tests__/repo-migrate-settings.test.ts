import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  record: {} as Record<string, unknown>,
  execute: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    [key.split('.').at(-1), ...Object.values(vars ?? {})].join('|'),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: async () => m.record },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: m.execute }),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: m.info, warn: m.warn },
}));

const { VERSION } = await import('../../version.js');
const { applyForkSettings, readForkSettings } = await import('../repo-migrate-settings.js');

const FORK = { repositoryGuid: 'f', grandGuid: 'g', parentGuid: 'g' };
const ALLOWED = { egress: { mode: 'open' }, workers: { run: true, by: 'person' } };
const member = { guid: 'f', name: 'shop:try', from: 'm1', to: 'm2', datastore: '/data' };
/** As a move does it: read before the disk goes aside, and given to the new machine before the first start. */
const carry = async (person: boolean) =>
  applyForkSettings({ member, person, settings: await readForkSettings(member) });
const answers = (...list: unknown[]) => {
  for (const one of list) {
    m.execute.mockResolvedValueOnce({ success: true, stdout: JSON.stringify(one) });
  }
};

beforeEach(() => {
  vi.resetAllMocks();
  m.record = FORK;
});

describe('the settings of a fork that is migrated', () => {
  it('come from the source to the target, with the word of the person who ordered it', async () => {
    answers({ allowed: ALLOWED }, { carried: ['egress', 'workers'] });
    await carry(true);
    expect(m.execute.mock.calls.map(([call]) => call)).toMatchObject([
      {
        functionName: 'repository_policy_get',
        machineName: 'm1',
        datastore: '/data',
        params: { name: 'f' },
        probe: true,
      },
      {
        functionName: 'repository_policy_set',
        machineName: 'm2',
        datastore: undefined,
        params: {
          name: 'f',
          grand: 'g',
          lineage_by: 'proven',
          allowed: JSON.stringify(ALLOWED),
          by: 'person',
          through: `rdc ${VERSION}`,
        },
        probe: true,
      },
    ]);
    expect(m.info).toHaveBeenCalledWith(
      '  settingsCarried|shop:try|settingNetwork, settingWorkers'
    );
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('are nobody’s order without a person, and what stays closed is said', async () => {
    answers({ allowed: ALLOWED }, { carried_held: 'held', carried_closed: 'closed' });
    await carry(false);
    expect(m.execute.mock.calls[1][0].params).not.toHaveProperty('by');
    expect(m.warn.mock.calls).toEqual([['held'], ['closed']]);
  });

  it.each([
    [
      'a machine that does not answer',
      () => m.execute.mockResolvedValue({ success: false, error: 'gone' }),
    ],
    ['settings that cannot be read', () => answers({ allowed: { error: 'gone' } })],
    [
      'a target that refuses them',
      () => (answers({ allowed: ALLOWED }), m.execute.mockRejectedValueOnce(new Error('gone'))),
    ],
  ])('%s is said, and the migrate goes on', async (_what, set) => {
    set();
    await carry(true);
    expect(m.warn).toHaveBeenCalledWith('settingsNotCarried|shop:try|m1|gone');
  });

  it('are no question for an app, and a fork without any has none', async () => {
    m.record = { repositoryGuid: 'a' };
    await carry(true);
    expect(m.execute).not.toHaveBeenCalled();
    m.record = FORK;
    answers({});
    await carry(true);
    expect(m.execute).toHaveBeenCalledTimes(1);
    expect(m.warn).not.toHaveBeenCalled();
  });
});
