/** `config field set|unset` as they are typed: a pointer above a value is judged by the values below it. */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  agent: true,
  judge: vi.fn(),
  write: vi.fn(),
  config: {} as object,
  decrypted: undefined as object | undefined,
}));
// The refusals of a strategy with a rule are checked as a person reads them, the others by their key.
vi.mock('../../../i18n/index.js', async (original) => {
  const { t } = await original<typeof import('../../../i18n/index.js')>();
  return {
    t: (key: string, vars?: Record<string, unknown>) =>
      key.startsWith('commands.backup.strategy.guard.')
        ? t(key, vars)
        : `${key} ${JSON.stringify(vars ?? {})}`,
  };
});
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../../services/policy/lineage-owner.js', () => ({
  assertAgentMayTakeBackups: m.judge,
}));
vi.mock('../../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));
vi.mock('../../../services/config/synced-write.js', () => ({ updateConfigAtPointer: m.write }));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: async () => m.config,
    getDecryptedConfig: async () => m.decrypted,
    getCurrentName: () => 'c',
  },
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), print: vi.fn() },
}));
vi.mock('../../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { createOutputState, runInRequestContext } = await import(
  '../../../services/core/request-context.js'
);
const { registerFieldCommands } = await import('../field.js');

const FAMILY = '/resources/repositories/shop';
const RECORD = `${FAMILY}/tags/latest`;
const record = { repositoryGuid: 'g', credential: 'old-secret', immutable: false };
const configWith = (extra: object = {}) => ({
  resources: { repositories: { shop: { grand: 'latest', tags: { latest: record } } } },
  ...extra,
});

const field = async (verb: string, pointer: string, ...rest: string[]) => {
  const program = new Command();
  registerFieldCommands(program, program);
  await program.parseAsync(['field', verb, '--pointer', pointer, ...rest], { from: 'user' });
};
const json = (value: unknown) => JSON.stringify(value);

beforeEach(() => {
  vi.clearAllMocks();
  m.write.mockReset();
  Object.assign(m, { agent: true, config: configWith(), decrypted: undefined });
});

describe('a credential below the pointer', () => {
  const changed = json({ ...record, credential: 'other' });

  it.each([true, false])('is not replaced without --current (agent: %s)', async (agent) => {
    m.agent = agent;
    for (const args of [
      [`${RECORD}/credential`, 'other'],
      [RECORD, changed],
    ]) {
      const error = await field('set', args[0], '--new', args[1]).catch((e: Error) => e);
      expect((error as Error).message).toContain(`${RECORD}/credential`);
      expect((error as Error).message).not.toContain('old-secret');
    }
    expect(m.write).not.toHaveBeenCalled();
  });

  it('is replaced with it', async () => {
    await field('set', `${RECORD}/credential`, '--new', 'other', '--current', 'old-secret');
    await field('set', RECORD, '--new', changed, '--current', json(record));
    expect(m.write).toHaveBeenCalledTimes(2);
  });

  it('needs no --current while it stays the same', async () => {
    await field('set', RECORD, '--new', json({ ...record, immutable: true }));
    expect(m.write).toHaveBeenCalledTimes(1);
  });

  it('is not removed with its parent, unless a person knows the parent', async () => {
    m.agent = false;
    await expect(field('unset', FAMILY)).rejects.toThrow(`${RECORD}/credential`);
    expect(m.write).not.toHaveBeenCalled();
    const family = { grand: 'latest', tags: { latest: record } };
    await field('unset', FAMILY, '--current', json(family));
    expect(m.write).toHaveBeenCalledTimes(1);
    // An agent could put it back with another tag behind the name, or placed elsewhere.
    m.agent = true;
    await expect(field('unset', FAMILY, '--current', json(family))).rejects.toThrow(
      'fieldByPerson'
    );
  });

  it('is compared with the real value of a sealed config, not with its placeholder', async () => {
    m.decrypted = configWith({ encryption: { mode: 'keyring' } });
    const placeholder = '<encrypted:x>';
    const tags = { latest: { ...record, credential: placeholder } };
    m.config = {
      resources: { repositories: { shop: { grand: 'latest', tags } } },
      encryption: { mode: 'keyring' },
    };
    const credential = `${RECORD}/credential`;
    await expect(
      field('set', credential, '--new', 'other', '--current', placeholder)
    ).rejects.toThrow(credential);
    await field('set', credential, '--new', 'other', '--current', 'old-secret');
    expect(m.write).toHaveBeenCalledTimes(1);
  });
});

describe('the policy', () => {
  const policy = { version: 1 };
  const other = { version: 1, teams: {} };

  it.each([
    ['directly', 'set', '/policy', other],
    ['through a member', 'set', '/policy/teams', {}],
    ['through the empty pointer', 'set', '', configWith({ policy: other })],
    ['by leaving it out', 'set', '', configWith()],
    ['by removing it', 'unset', '/policy', undefined],
  ])('is not changed by an agent %s', async (_how, verb, pointer, value) => {
    m.config = configWith({ policy });
    const rest = value === undefined ? [] : ['--new', json(value)];
    await expect(field(verb, pointer, ...rest)).rejects.toThrow('fieldByPerson');
    await expect(field(verb, pointer, ...rest, '--current', json(policy))).rejects.toThrow(
      'fieldByPerson'
    );
    expect(m.write).not.toHaveBeenCalled();
  });

  it('is changed by a person as before', async () => {
    m.agent = false;
    m.config = configWith({ policy });
    await field('set', '/policy', '--new', json(other));
    expect(m.write).toHaveBeenCalledTimes(1);
  });
});

describe('a person', () => {
  beforeEach(() => {
    m.agent = false;
  });

  it('adds values, and a member of a value that is registered whole', async () => {
    m.config = configWith({ access: { keys: {} } });
    await field('set', '/resources/machines/web', '--new', json({ ip: '10.0.0.1', user: 'u' }));
    await field('set', '/access/ranges', '--new', json({ ipv4: [] }));
    await field('set', '/defaults/language', '--new', 'de');
    expect(m.write).toHaveBeenCalledTimes(3);
  });

  it('gets no answer for a pointer that is none, or that would reach every object', async () => {
    await expect(field('set', 'defaults/language', '--new', 'de')).rejects.toThrow('NotFound');
    await expect(field('set', '/__proto__/x', '--new', 'y')).rejects.toThrow('NotFound');
    expect(m.write).not.toHaveBeenCalled();
  });
});

describe('a config that changed after it was read', () => {
  it('is judged again as it is when the edit is written', async () => {
    const meanwhile = configWith();
    meanwhile.resources.repositories.shop.tags.latest = { ...record, credential: 'newer-secret' };
    m.write.mockImplementation(async (_name, _pointer, edit) => edit(meanwhile));
    await expect(
      field('set', `${RECORD}/credential`, '--new', 'other', '--current', 'old-secret')
    ).rejects.toThrow(`${RECORD}/credential`);
  });
});

describe('what counts as a fork', () => {
  const own = { repositoryGuid: 'g', credential: 'old-secret', immutable: false };
  const elsewhere = json('11111111-1111-4111-8111-111111111111');

  it.each([
    ['at the field', `${RECORD}/grandGuid`, elsewhere, ['--current', 'null']],
    ['at the record', RECORD, json({ ...own, grandGuid: 'other' }), ['--current', json(own)]],
  ])('is not said by an agent %s', async (_how, pointer, value, proof) => {
    await expect(field('set', pointer, '--new', value, ...proof)).rejects.toThrow('lineageField');
    expect(m.write).not.toHaveBeenCalled();
  });

  it('is not said on an archived repository either', async () => {
    const archived = { ...own, name: 'old', deletedAt: '2026-12-01T00:00:00.000Z' };
    m.config = { resources: { repositories: {}, deletedRepositories: [archived] } };
    await expect(
      field('set', '/resources/deletedRepositories/0/grandGuid', '--new', elsewhere)
    ).rejects.toThrow('lineageField');
  });

  it('is said by a person', async () => {
    m.agent = false;
    await field('set', `${RECORD}/grandGuid`, '--new', elsewhere);
    expect(m.write).toHaveBeenCalledTimes(1);
  });
});

describe('which repository a bare name means, and where it is placed', () => {
  const tags = { latest: record, copy: { repositoryGuid: 'f', grandGuid: 'g', immutable: false } };
  const family = { grand: 'latest', placement: { machine: 'prod' }, tags };
  const moved = { ...family, grand: 'copy' };
  const placed = { ...family, placement: { machine: 'dev-vm' } };

  it.each([
    ['the tag', `${FAMILY}/grand`, 'copy', 'latest'],
    ['the tag, with the family', FAMILY, json(moved), json(family)],
    ['the machine', `${FAMILY}/placement/machine`, 'dev-vm', 'prod'],
    ['the machine, with the family', FAMILY, json(placed), json(family)],
    [
      'the placement as a whole',
      `${FAMILY}/placement`,
      json({ datastore: 'd' }),
      json(family.placement),
    ],
  ])('is not changed by an agent: %s', async (_what, pointer, value, current) => {
    m.config = { resources: { repositories: { shop: family } } };
    await expect(field('set', pointer, '--new', value, '--current', current)).rejects.toThrow(
      'fieldByPerson'
    );
    expect(m.write).not.toHaveBeenCalled();
    m.agent = false;
    await field('set', pointer, '--new', value, '--current', current);
    expect(m.write).toHaveBeenCalledTimes(1);
  });
});

describe('how long a strategy keeps backups', () => {
  const strategy = { schedule: '0 3 * * *', retention: { keepLast: 7 } };
  const base = '/resources/backupStrategies/nightly';
  beforeEach(() => {
    m.config = { resources: { backupStrategies: { nightly: strategy } } };
  });
  const edits: [string, string, string[]][] = [
    ['set', `${base}/retention/keepLast`, ['1']],
    ['set', `${base}/retention`, [json({ keepLast: 1 })]],
    ['set', base, [json({ ...strategy, retention: { keepLast: 1 } })]],
    ['unset', `${base}/retention`, []],
  ];

  it.each(edits)('an agent may not %s %s, and is given the command', async (verb, at, args) => {
    const rest = args.flatMap((value) => ['--new', value]);
    await expect(field(verb, at, ...rest)).rejects.toThrow(
      'rdc backup strategy set nightly --retention'
    );
    expect(m.write).not.toHaveBeenCalled();
  });

  it('it may change the rest of the strategy, and a person all of it', async () => {
    await field('set', `${base}/schedule`, '--new', '0 4 * * *');
    m.agent = false;
    await field('set', `${base}/retention/keepLast`, '--new', '1');
    expect(m.write).toHaveBeenCalledTimes(2);
  });
});

describe('what a strategy with a rule covers', () => {
  const tags = (repositoryGuid: string) => ({
    grand: 'latest',
    tags: { latest: { repositoryGuid } },
  });
  const nightly = { schedule: '0 3 * * *', include: ['shop'], retention: { keepLast: 1 } };
  const configOf = (strategy: object, extra: object = {}) => ({
    resources: {
      backupStrategies: { nightly: strategy },
      repositories: { shop: tags('one'), mail: tags('two'), ...extra },
    },
  });
  const include = '/resources/backupStrategies/nightly/include';
  beforeEach(() => {
    m.config = configOf(nightly);
    m.judge.mockReset().mockResolvedValue(undefined);
    m.write.mockImplementation((_n: string, _p: string, edit: (cfg: object) => object) =>
      Promise.resolve(edit(m.config))
    );
  });

  it('an agent is asked about each repository it adds, and nothing is written on a refusal', async () => {
    m.judge.mockRejectedValue(new Error('refused'));
    for (const [pointer, value] of [
      [include, json(['shop', 'mail'])],
      ['/resources/backupStrategies/nightly', json({ ...nightly, include: undefined })],
    ]) {
      m.judge.mockClear();
      await expect(field('set', pointer, '--new', value)).rejects.toThrow('refused');
      expect(m.judge.mock.calls).toEqual([['two']]);
    }
    m.judge.mockClear();
    await expect(field('unset', include)).rejects.toThrow('refused');
    expect(m.judge.mock.calls).toEqual([['two']]);
    expect(m.write).not.toHaveBeenCalled();
  });

  it('nothing is asked where it covers less, has no rule, or a person does it', async () => {
    await field('set', '/resources/backupStrategies/nightly/exclude', '--new', json(['mail']));
    m.config = configOf({ ...nightly, retention: undefined });
    await field('unset', include);
    m.config = configOf(nightly);
    m.agent = false;
    await field('unset', include);
    expect(m.judge).not.toHaveBeenCalled();
    expect(m.write).toHaveBeenCalledTimes(3);
  });

  it('a rule that another strategy held back is asked about when an agent takes that one away', async () => {
    const weekly = { ...nightly, retention: { keepLast: 9 } };
    const both = configOf(nightly).resources;
    m.config = {
      resources: {
        ...both,
        machines: { m1: { backupStrategies: ['nightly', 'weekly'] } },
        backupStrategies: { nightly, weekly },
      },
    };
    await field('set', '/resources/backupStrategies/weekly/include', '--new', json(['mail']));
    expect(m.judge.mock.calls.flat().sort()).toEqual(['one', 'two']);
  });

  it('the product AI is refused in a served request, and a person in the web console is not', async () => {
    const served = (agent: boolean, value: unknown) =>
      runInRequestContext(
        { output: createOutputState(), stdout: [], stderr: [], ...(agent && { agent }) },
        () => field('set', include, '--new', json(value), '--current', json(['shop']))
      );
    m.agent = false;
    await expect(served(true, ['shop', 'mail'])).rejects.toThrow(
      'A person changes it at a terminal'
    );
    expect(m.write).not.toHaveBeenCalled();
    await served(true, ['shop:latest']);
    await served(false, ['shop', 'mail']);
    expect(m.write).toHaveBeenCalledTimes(2);
    expect(m.judge).not.toHaveBeenCalled();
  });

  it('what another device has added since is refused: nobody was asked about it', async () => {
    m.write.mockImplementation((_n: string, _p: string, edit: (cfg: object) => object) =>
      Promise.resolve(edit(configOf({ ...nightly, include: ['shop'] }, { wiki: tags('three') })))
    );
    await expect(field('unset', include)).rejects.toThrow('Repeat the command');
  });
});
