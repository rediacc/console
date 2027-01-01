import { beforeEach, describe, expect, it, vi } from 'vitest';

type Answer = Record<string, unknown> | Error;

const m = vi.hoisted(() => ({
  record: {} as Record<string, unknown>,
  /** What each call answers, by function and machine. An error is a call that fails. */
  answers: {} as Record<string, Answer>,
  calls: [] as { functionName: string; machineName: string; params: Record<string, unknown> }[],
  tickets: [] as object[],
  info: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    [key.split('.').at(-1), ...Object.values(vars ?? {})].join('|'),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: () => Promise.resolve(m.record) },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: (typeof m.calls)[number]) => {
      m.calls.push(call);
      const said = m.answers[`${call.functionName.replace('repository_', '')} ${call.machineName}`];
      if (said instanceof Error) return Promise.reject(said);
      if (!said) return Promise.resolve({ success: false, exitCode: 1, error: 'gone' });
      return Promise.resolve({ success: true, stdout: JSON.stringify(said) });
    },
  }),
}));
vi.mock('../../services/jobs/command-job.js', () => ({ commandJobTickets: () => m.tickets }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: m.info, warn: m.warn },
}));

const { VERSION } = await import('../../version.js');
const { applyForkSettings, keptOnTheWay, readForkSettings, settingsOnTheWay } = await import(
  '../repo-migrate-settings.js'
);

const FORK = { repositoryGuid: 'f', grandGuid: 'g', parentGuid: 'g' };
/** It carries the lineage of another one, and nothing proves that it is a fork. */
const UNPROVEN = { repositoryGuid: 'f', grandGuid: 'g' };
const member = { guid: 'f', name: 'shop:try', from: 'm1', to: 'm2', datastore: '/data' };
const command = 'rdc repo migrate shop --to m2';

/** The answer of `repository_policy_get` about a fork with this network policy. */
const fork = (mode: string, { shells = 'bound', run = false } = {}) => ({
  egress: { effective: mode, shells, parked: !run },
  allowed: { egress: { mode }, workers: { run } },
});
const give = (settings: string | undefined, person = true) =>
  applyForkSettings({ member, person, settings, command });
/** As a move does it: read before the disk goes aside, and given to the new machine before the first start. */
const carry = async (person = true) => give(await readForkSettings(member), person);
const refusal = async (what: Promise<unknown>): Promise<Error & { exitCode?: number }> => {
  const error = await what.then(
    () => undefined,
    (thrown: Error) => thrown
  );
  if (!error) throw new Error('it was not refused');
  return error;
};
const called = () => m.calls.map((c) => `${c.functionName} ${c.machineName}`);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(m, { record: FORK, answers: {}, calls: [], tickets: [] });
});

describe('the settings of a fork that is migrated', () => {
  it('come from the source to the target, with the word of the person who ordered it', async () => {
    m.answers = {
      'policy_get m1': fork('none', { run: true }),
      'policy_set m2': { carried: ['egress', 'workers'] },
      'policy_get m2': fork('none', { run: true }),
    };
    await carry();
    expect(m.calls).toMatchObject([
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
          allowed: JSON.stringify(fork('none', { run: true }).allowed),
          by: 'person',
          through: `rdc ${VERSION}`,
        },
        probe: true,
      },
      { functionName: 'repository_policy_get', machineName: 'm2', params: { name: 'f' } },
    ]);
    expect(m.info).toHaveBeenCalledWith(
      '  settingsCarried|shop:try|settingNetwork, settingWorkers'
    );
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('are nobody’s order without a person, and what stays closed is said', async () => {
    m.answers = {
      'policy_get m1': fork('open', { run: true }),
      'policy_set m2': { carried_held: 'held', carried_closed: 'closed' },
      'policy_get m2': fork('registry'),
    };
    await carry(false);
    expect(m.calls[1].params).not.toHaveProperty('by');
    expect(m.warn.mock.calls).toEqual([['held'], ['closed']]);
  });

  it('are no question for an app', async () => {
    m.record = { repositoryGuid: 'a' };
    await carry();
    expect(m.calls).toEqual([]);
  });

  it('a fork without any is still made known to the target as a fork', async () => {
    const plain = { egress: { effective: 'registry', shells: 'bound', parked: true } };
    m.answers = { 'policy_get m1': plain, 'policy_set m2': {}, 'policy_get m2': plain };
    await carry();
    expect(m.calls[1].params).toMatchObject({ grand: 'g', lineage_by: 'proven' });
    expect(m.calls[1].params).not.toHaveProperty('allowed');
    expect(m.warn).not.toHaveBeenCalled();
  });
});

describe('a setting that did not come along', () => {
  it('narrower, and the hand-over fails: refused, with the setting and both commands', async () => {
    m.answers = { 'policy_get m1': fork('none'), 'policy_get m2': fork('registry') };
    const error = await refusal(carry());
    expect(error).toMatchObject({ exitCode: 12 });
    expect(error.message).toContain('settingsMissing|');
    expect(error.message).toContain('|settingNetwork|');
    expect(error.message).toContain('rdc repo policy set shop:try --egress none');
    expect(error.message).toContain(command);
  });

  it('narrower, and the hand-over throws: refused as well', async () => {
    m.answers = {
      'policy_get m1': fork('none'),
      'policy_set m2': new Error('broken line'),
      'policy_get m2': fork('registry'),
    };
    await expect(carry()).rejects.toThrow('--egress none');
  });

  it('narrower, and the target took nothing without an error: refused', async () => {
    m.answers = {
      'policy_get m1': fork('none'),
      'policy_set m2': {},
      'policy_get m2': fork('registry'),
    };
    await expect(carry()).rejects.toThrow('--egress none');
  });

  it.each([
    ['no answer', undefined],
    ['an answer that does not say it', { machine_default: null }],
  ])('narrower than open, and %s when the target is asked: refused', async (_what, there) => {
    m.answers = { 'policy_get m1': fork('registry'), 'policy_set m2': { carried: ['egress'] } };
    if (there) m.answers['policy_get m2'] = there;
    const error = await refusal(carry());
    expect(error.message).toContain('--egress registry --egress-shells bound --workers held');
  });

  it('workers that were held and run there from an earlier stay: refused', async () => {
    m.answers = {
      'policy_get m1': fork('registry'),
      'policy_set m2': {},
      'policy_get m2': fork('registry', { run: true }),
    };
    await expect(carry()).rejects.toThrow('rdc repo policy set shop:try --workers held');
  });

  it('wider, and the hand-over fails: only a warning', async () => {
    m.answers = {
      'policy_get m1': fork('open', { run: true }),
      'policy_get m2': fork('registry'),
    };
    await carry();
    expect(m.warn).toHaveBeenCalledWith('settingsNotCarried|shop:try|m1|gone');
  });

  it('a fork that runs there already is not refused: its settings are those of now', async () => {
    m.answers = {
      'policy_get m1': fork('none'),
      'policy_set m2': {},
      'policy_get m2': fork('open'),
      'list m2': [{ name: 'f', mounted: true }] as never,
    };
    await carry();
    expect(called().at(-1)).toBe('repository_list m2');
  });
});

describe('settings that nobody could read on the source', () => {
  it.each([
    ['no answer', undefined],
    ['an error in the answer', { egress: { effective: 'none' }, allowed: { error: 'gone' } }],
    ['an answer without what is in force', { machine_default: null }],
  ])('%s: taken for the narrowest, so the default is refused', async (_what, there) => {
    if (there) m.answers['policy_get m1'] = there;
    m.answers['policy_set m2'] = {};
    m.answers['policy_get m2'] = fork('registry');
    const error = await refusal(carry());
    expect(error.message).toContain('settingsMissingUnread|');
    expect(error.message).toContain('rdc repo policy set shop:try --egress none');
  });

  it('once the narrowest is in force there, the same move goes on', async () => {
    m.answers = { 'policy_set m2': {}, 'policy_get m2': fork('none') };
    await carry();
    expect(m.warn).toHaveBeenCalledWith('settingsNotCarried|shop:try|m1|gone');
  });
});

describe('one that may be a fork and is not proven', () => {
  beforeEach(() => void (m.record = UNPROVEN));

  it('starts when nothing had limited it, and the machine is told nothing about it', async () => {
    const open = { egress: { effective: 'open', shells: 'bound', parked: false } };
    m.answers = { 'policy_get m1': open, 'policy_get m2': open };
    await carry();
    expect(called()).not.toContain('repository_policy_set m2');
  });

  it('is refused when it had been limited, and both answers of a person are named', async () => {
    m.answers = {
      'policy_get m1': fork('none'),
      'policy_get m2': { egress: { effective: 'open', shells: 'bound', parked: false } },
    };
    const { message } = await refusal(carry());
    expect(message).toContain(
      'rdc repo policy set shop:try --lineage fork --egress none --workers held'
    );
    expect(message).toContain('settingsIfApp|shop:try');
  });

  it('is not asked about any more once a person has said that it is an app', async () => {
    m.answers = { 'policy_get m1': fork('none') };
    const settings = await readForkSettings(member);
    m.record = { ...UNPROVEN, lineage: 'original' };
    await give(settings);
    expect(called()).toEqual(['repository_policy_get m1']);
  });
});

describe('a move that goes on after a break', () => {
  const ticket = (startedAt: string, more = {}) => ({
    startedAt,
    steps: [
      { name: 'moveArrived' },
      {
        // As a ticket names a step that compares the app first.
        name: 'moveComplete-guarded',
        params: { guid: 'f', source: 'm1', target: 'm2', settings: startedAt, ...more },
      },
    ],
  });

  it('takes what the last run of this move had read, and asks no machine', async () => {
    m.tickets = [ticket('2026-01-01'), ticket('2026-01-03'), ticket('2026-01-02')];
    expect(await settingsOnTheWay(member)).toBe('2026-01-03');
    expect(m.calls).toEqual([]);
  });

  it('without a ticket of this move nobody knows them', async () => {
    m.tickets = [ticket('2026-01-01', { target: 'm3' }), ticket('2026-01-01', { guid: 'x' })];
    m.answers = { 'policy_set m2': {}, 'policy_get m2': fork('registry') };
    await expect(give(await settingsOnTheWay(member))).rejects.toThrow('--egress none');
  });

  it('the limits come from the same ticket, and without one there are none', () => {
    expect(keptOnTheWay(member, 'limits')).toBeUndefined();
    m.tickets = [ticket('2026-01-01', { limits: 'kept' })];
    expect(keptOnTheWay(member, 'limits')).toBe('kept');
  });

  it('is no question for an app', async () => {
    m.record = { repositoryGuid: 'a' };
    expect(await settingsOnTheWay(member)).toBeUndefined();
  });
});
