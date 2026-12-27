/** A connection with limits hears no name of a machine or an app that lies outside of them, whatever a command has to say. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../../../i18n/index.js';
import { openMoveError } from '../../repo/not-where-expected.js';
import { outputService } from '../output.js';
import { answerWithinLimits, coverage, eventWithinLimits, sayable } from '../outside-names.js';
import {
  type CommandRequestContext,
  createOutputState,
  createRequestConfigScope,
  currentRequestContext,
  runInRequestContext,
} from '../request-context.js';

const GUID = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const tag = { repositoryGuid: GUID, credential: 'key' };
/** `shop` and its fork are on m1, `bank` and `web` on m2, `old` was deleted on m3. */
const CONFIG = {
  resources: {
    machines: { m1: {}, m2: {} },
    repositories: {
      shop: { grand: 'latest', placement: { machine: 'm1' }, tags: { latest: tag, qa: tag } },
      bank: { grand: 'latest', placement: { datastore: 'big' }, tags: { latest: tag, test: tag } },
      safe: { grand: 'latest', placement: { datastore: 'small' }, tags: { latest: tag } },
      web: { grand: 'latest', placement: { machine: 'm2' }, tags: { latest: tag } },
    },
    deletedRepositories: [{ ...tag, name: 'old', tag: 'latest', asideOn: 'm3' }],
  },
  state: { datastores: { big: { attachedTo: 'm2' }, small: { attachedTo: 'm1' } } },
} as unknown as RdcConfig;

const as = <T>(
  limits: CommandRequestContext['limits'],
  read: () => T,
  config = CONFIG
): Promise<T> =>
  runInRequestContext(
    {
      ...{ output: createOutputState(), stdout: [], stderr: [] },
      config: createRequestConfigScope(config),
      ...(limits && { limits }),
    },
    () => Promise.resolve(read())
  ) as Promise<T>;
const M1 = { machines: ['m1'] };
const SHOP = { repos: ['shop', 'shop:*'] };

describe('a value in a sentence of rdc', () => {
  it.each([
    ['a machine outside', 'm2', 'another machine'],
    ['one that only a deleted app names', 'm3', 'another machine'],
    ['an app whose datastore is on a machine outside', 'bank', 'another app'],
    ['a fork outside', 'bank:test', 'another app'],
    ['a deleted app outside', 'old:latest', 'another app'],
    ['an app outside on its machine', 'bank@m2', 'another app'],
    ['a covered app on a machine outside', 'shop@m2', 'shop@(another machine)'],
    ['a list', 'm1, m2', 'm1, another machine'],
    [
      'a sentence with a quoted name',
      'the port of "bank" is taken',
      'the port of "another app" is taken',
    ],
    [
      'a command for a machine outside',
      'rdc repo delete shop@m2',
      'a person who sees the whole config',
    ],
    [
      'a command with an app outside',
      'rdc repo undelete bank --as shop',
      'a person who sees the whole config',
    ],
    ['the words of a machine', 'it was moved to m2.', 'it was moved to another machine.'],
    ['the machine of the connection', 'm1', 'm1'],
    ['its app', 'shop:latest', 'shop:latest'],
    ['its fork', 'shop:qa', 'shop:qa'],
    ['a command of its own', 'rdc repo up shop@m1', 'rdc repo up shop@m1'],
    ['an id', GUID, GUID],
    ['a word that is a name as well', 'the web server is busy', 'the web server is busy'],
  ])('%s', async (_what, value, said) => {
    for (const limits of [M1, SHOP]) expect(await as(limits, () => sayable(value))).toBe(said);
    // Control: a connection that sees the whole config, and rdc in a terminal.
    expect(await as(undefined, () => sayable(value))).toBe(value);
    expect(sayable(value)).toBe(value);
  });

  it('an app of a covered datastore has its name', async () => {
    expect(await as(M1, () => sayable('safe'))).toBe('safe');
  });

  it('both limits hold together', async () => {
    const both = { machines: ['m1', 'm2'], repos: ['shop'] };
    expect(await as(both, () => sayable('m2, web, shop, shop:qa'))).toBe(
      'm2, another app, shop, another app'
    );
  });

  it('the bare name of a family is its original, whatever tag that has', async () => {
    const id = (n: number) => ({ ...tag, repositoryGuid: GUID.replace(/^0/, String(n)) });
    const home = { placement: { machine: 'm1' } };
    const config = {
      resources: {
        machines: { m1: {} },
        repositories: { desk: { ...home, grand: 'live', tags: { live: id(1), latest: id(2) } } },
        // One whose family is there, one whose family is gone with it, and a fork of such a family.
        deletedRepositories: [
          { ...home, ...id(3), name: 'desk', tag: 'old' },
          { ...home, ...id(4), name: 'till', tag: 'live' },
          { ...home, ...id(5), name: 'till', tag: 'latest', grandGuid: id(4).repositoryGuid },
        ],
      },
    } as unknown as RdcConfig;
    const covered = (repos: string[]) =>
      as({ repos }, () => [1, 2, 3, 4, 5].filter((n) => coverage()(id(n).repositoryGuid)), config);
    expect(await covered(['desk'])).toEqual([1]);
    expect(await covered(['desk:live'])).toEqual([1]);
    expect(await covered(['desk:latest'])).toEqual([2]);
    expect(await covered(['desk:*'])).toEqual([1, 2, 3]);
    expect(await covered(['till'])).toEqual([4]);
    expect(await covered(['till:latest'])).toEqual([5]);
    const said = await as(
      { repos: ['desk'] },
      () => sayable('desk, desk:live, desk:latest'),
      config
    );
    expect(said).toBe('desk, desk:live, another app');
  });

  it('goes on with the names of the config that a write of the request has left', async () => {
    const before = { type: 'log', msg: 'later-app is up' };
    const said = await as(M1, () => {
      const first = eventWithinLimits(before).msg;
      const scope = currentRequestContext()?.config;
      const later = structuredClone(CONFIG);
      Object.assign(later.resources?.repositories ?? {}, {
        'later-app': { grand: 'latest', placement: { machine: 'm2' }, tags: { latest: tag } },
      });
      if (scope) scope.config = later;
      return [first, eventWithinLimits(before).msg];
    });
    expect(said).toEqual(['later-app is up', 'another app is up']);
  });

  it('looks at the config once for a request, however many lines a program writes', async () => {
    const reads = vi.fn();
    const config = structuredClone(CONFIG);
    const { resources } = config;
    Object.defineProperty(config, 'resources', { get: () => (reads(), resources) });
    const count = async (lines: number) => {
      reads.mockClear();
      await as(
        M1,
        () => {
          reads.mockClear();
          for (let n = 0; n < lines; n++) eventWithinLimits({ type: 'log', msg: `bank ${n}` });
        },
        config
      );
      return reads.mock.calls.length;
    };
    expect(await count(500)).toBe(await count(1));
  });

  // One of each way on which steps of a delete, a move, a way back and an own port name a second machine or a second app.
  const about = {
    repository: 'shop',
    name: 'shop',
    machine: 'm1',
    from: 'm1',
    to: 'm2',
    there: 'm2',
    home: 'm2',
    place: 'm2',
    places: 'm2',
    others: 'm2',
    machines: 'm2',
    other: 'bank',
    relative: 'bank',
    app: 'bank',
    holder: 'bank',
    wanted: 'm1',
    forks: 'shop:qa, bank',
    names: 'shop, bank',
    until: 'then',
    port: 25,
    reason: 'r',
    command: 'rdc repo delete shop@m2',
  };
  it.each([
    'commands.repo.delete.livesThere',
    'commands.repo.delete.twoPlaces',
    'commands.repo.delete.copyUnknown',
    'commands.repo.delete.backupsBelongElsewhere',
    'commands.repo.undelete.livesElsewhere',
    'commands.repo.undelete.movedUnknown',
    'commands.repo.undelete.newerUntil',
    'commands.repo.undelete.apartStays',
    'commands.repo.migrate.movedElsewhere',
    'commands.repo.migrate.place.next',
    'commands.repo.ownPort.refusal.inUse',
    'commands.repo.ownPort.refusal.reserved',
    'services.familyPlace.other',
    'services.neverStarted.elsewhere',
    'services.move.split',
    'commands.repo.undelete.partLeftApp',
    'commands.repo.migrate.lost.othersStay',
    'errors.repo.networkIdTaken',
    'services.destroyGuard.strangerApp',
  ])('%s', async (key) => {
    expect(t(key, about)).toMatch(/\b(m2|bank)\b/);
    const said = await as(M1, () => t(key, about));
    expect(said).not.toMatch(/\b(m2|bank)\b/);
    expect(said).toMatch(/another (machine|app)|a person who sees/);
  });
});

describe('an answer', () => {
  const move = { to: 'm2', step: 'started', family: [] } as never;
  const refusal = () => {
    const { message, next } = openMoveError({ name: 'shop', guid: GUID }, { from: 'm1', move });
    return { errors: [{ message, next }] };
  };

  it('has no name outside in its message, and no way on that leads there', async () => {
    const text = JSON.stringify(await as(M1, () => answerWithinLimits(refusal())));
    expect(text).toContain('another machine');
    expect(text).not.toContain('m2');
    expect(text).toContain('"options":[]');
    expect(JSON.stringify(refusal())).toContain('rdc repo migrate shop --to m2');
  });

  const DATA = {
    repository: 'shop',
    machine: 'm1',
    movedTo: 'm9',
    newerCopy: { is: 'kept', machine: 'm2' },
    forksElsewhere: [{ name: 'bank:test', guid: GUID, machine: 'm2' }],
    containers: [{ name: 'web', state: 'running' }],
    count: 3,
    at: null,
  };

  it('keeps its form, and its data name nothing outside', async () => {
    expect(await as(M1, () => answerWithinLimits(DATA))).toEqual({
      ...DATA,
      movedTo: 'another machine',
      newerCopy: { is: 'kept', machine: 'another machine' },
      forksElsewhere: [{ name: 'another app', guid: GUID, machine: 'another machine' }],
    });
  });

  it('goes through it on its way out, and is untouched without limits', async () => {
    const print = () => JSON.parse(outputService.format({ ...DATA }, 'json')).data;
    expect((await as(M1, print)).newerCopy.machine).toBe('another machine');
    expect(await as(undefined, print)).toEqual(DATA);
  });
});
