/** Whose snapshot a command reads (backup-lines.ts). The account server here answers as the real one does. */

import { createHash } from 'node:crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberFamilies } from '../../config/short-name.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';

interface Stream {
  repositoryGuid: string;
  machineId: string;
  storeId: string;
  /** Times of its snapshots. */
  taken: string[];
  /** Where it is not the one of the family. */
  lineage?: string;
  /** Absent as from an older server. */
  replaced?: boolean;
  /** Lines with the same one have the same snapshots: a copy of the store. */
  id?: string;
}

const w = vi.hoisted(() => ({
  streams: [] as Stream[],
  names: {} as Record<string, string>,
  places: {} as Record<string, string | { datastore: string }>,
  codes: {} as Record<string, string[]>,
  person: true,
  agent: false,
  choice: '',
  agrees: true as boolean | undefined,
  asked: [] as string[],
  said: [] as string[],
  /** Where the last command was told to read. */
  lineage: undefined as string | undefined,
  ranked: ['home'],
}));
const LINEAGE = 'app';
const idOf = (s: Stream, at: string) => {
  const of = s.id ?? `${s.repositoryGuid}/${s.machineId}/${s.storeId}/${s.lineage}`;
  const hex = createHash('sha256').update(of).digest('hex').slice(0, 16);
  return `${at.replace(/[-:]|\.\d+/g, '')}-${hex}`;
};
const lineageOf = (s: Stream) => s.lineage ?? LINEAGE;
const streamId = (s: Stream) => `${s.repositoryGuid}/${s.machineId}/${s.storeId}/${lineageOf(s)}`;

vi.mock('../../account/account-client.js', () => ({
  accountServerFetch: (path: string) => {
    const url = new URL(path, 'https://x');
    if (url.pathname.endsWith('/backups/status')) {
      const streams = w.streams.map((s) => ({
        ...{ streamId: streamId(s), storeId: s.storeId, lineageGuid: lineageOf(s) },
        ...(s.replaced === undefined ? {} : { replaced: s.replaced }),
        ...{ repositoryGuid: s.repositoryGuid, machineId: s.machineId },
        newestSnapshotId: s.taken.length > 0 ? idOf(s, s.taken.at(-1) ?? '') : null,
        newestSnapshotAt: s.taken.at(-1) ?? null,
      }));
      const foreign = {
        ...streams[0],
        ...{ lineageGuid: 'another app', repositoryGuid: 'another app' },
        streamId: 'of another app',
        newestSnapshotAt: '2030-01-01T00:00:00Z',
      };
      return Promise.resolve({ streams: [...streams, foreign] });
    }
    if (url.pathname.includes('/stores/lineage/')) {
      const stores = w.ranked.map((storeId) => ({ storeId, newestSnapshotId: 'x' }));
      return Promise.resolve({ stores });
    }
    const q = url.searchParams;
    // Only in the lineage it is asked about, as the real one.
    const stream = w.streams.find(
      (s) =>
        lineageOf(s) === q.get('lineage') &&
        (q.get('storeId') ?? s.storeId) === s.storeId &&
        s.taken.some((t) => idOf(s, t) === q.get('anchorSnapshotId'))
    );
    const at = q.get('at');
    const time = stream?.taken
      .filter((t) => (at ? t <= at : idOf(stream, t) === q.get('anchorSnapshotId')))
      .at(-1);
    if (!stream || !time) return Promise.reject(Object.assign(new Error('none'), { status: 404 }));
    return Promise.resolve({
      snapshotId: idOf(stream, time),
      createdAt: time,
      streamId: streamId(stream),
    });
  },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getRepositoryGuidMap: () => Promise.resolve(w.names),
    getRepository: (key: string) => {
      const place = (w.places[key] ?? w.places[`${key}:latest`]) as
        | string
        | { datastore: string }
        | undefined;
      return Promise.resolve(
        place && { placement: typeof place === 'string' ? { machine: place } : place }
      );
    },
  },
}));
vi.mock('../../config/config-datastores.js', () => ({
  at: (map: Record<string, unknown>, key: string) => map[key],
  listDatastoreState: () => Promise.resolve({ fast: { attachedTo: 'B' } }),
}));
vi.mock('../../account/machine-codes.js', () => ({
  machineCodesOf: (name: string) => Promise.resolve(w.codes[name] ?? []),
  machineNamesByCode: () =>
    Promise.resolve(
      new Map(Object.entries(w.codes).flatMap(([name, codes]) => codes.map((c) => [c, name])))
    ),
}));
vi.mock('../../../utils/person-here.js', () => ({
  personIsHere: () => w.person && !w.agent,
  personConfirms: (question: string) => {
    w.asked.push(question);
    return Promise.resolve(w.person && !w.agent ? w.agrees : undefined);
  },
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => w.agent }));
vi.mock('../../../utils/prompt.js', () => ({
  askChoice: (question: string, choices: { name: string; value: string }[]) => {
    w.asked.push([question, ...choices.map((c) => c.name)].join('\n'));
    return Promise.resolve(w.choice);
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: (line: string) => void w.said.push(line) },
}));

const { backupsElsewhere, otherLineageOf, ownersByStream, snapshotsOf } = await import(
  '../backup-lines.js'
);

const NOW = '2026-12-25T00:00:00.000Z';
const night = (day: number, hour = '02') =>
  `2026-12-${String(day).padStart(2, '0')}T${hour}:00:00.000Z`;
const line = (
  repositoryGuid: string,
  machineId: string,
  taken: string[],
  storeId = 'home'
): Stream => ({
  ...{ repositoryGuid, machineId, storeId, taken },
});
const APP_ON_B = line('app', 'code-b', [night(20), night(21)]);
const FORK_ON_B = line('fork', 'code-b', [night(20, '03'), night(21, '03')]);
/** Kept on A after the move to B, and backed up every night since. */
const OLD_ON_A = line('app', 'code-a', [night(1), night(22), night(24)]);

type Options = Parameters<typeof snapshotsOf>[2];
/** What the command reads from `store`. The look-up is the one of the account, as resolveSnapshotAt sends it. */
async function read(
  named: {
    key?: string;
    guid?: string;
    machine?: string;
    lineage?: string;
    command?: 'restore' | 'browse' | 'check' | 'download';
    withItsLicence?: boolean;
    askMachine?: () => Promise<string | undefined>;
  } = {},
  at = NOW,
  options: Options = {},
  store = 'home'
): Promise<string> {
  const { accountServerFetch } = await import('../../account/account-client.js');
  const find = await snapshotsOf(
    { key: 'shop', guid: 'app', lineage: LINEAGE, command: 'restore', ...named },
    at,
    options,
    async (anchor, _store, lineage) => {
      const row = await accountServerFetch<{ snapshotId: string }>(
        `/backups/snapshots/resolve?lineage=${lineage}&anchorSnapshotId=${anchor}&at=${encodeURIComponent(at)}`
      );
      return row.snapshotId;
    }
  );
  w.lineage = find.lineage;
  return find(store);
}

/** The stores a command tries for the app on B, in that order. */
async function order(): Promise<string[] | undefined> {
  const named = { key: 'shop', guid: 'app', lineage: LINEAGE, machine: 'B' };
  const find = await snapshotsOf({ ...named, command: 'restore' }, NOW, {}, () =>
    Promise.resolve('')
  );
  return find.pick?.stores;
}

beforeEach(() => {
  w.ranked = ['home'];
  Object.assign(w, {
    streams: [APP_ON_B, FORK_ON_B, OLD_ON_A],
    names: { app: 'shop:latest', fork: 'shop:pre-cve' },
    places: { 'shop:latest': 'B', 'shop:pre-cve': 'B' },
    codes: { A: ['code-a'], B: ['code-b'] },
    ...{ person: false, agent: false, choice: '', agrees: true, asked: [], said: [] },
  });
});

describe('the newest is not taken because it is the newest', () => {
  it('the app on its machine: not the fork, and not the old image that was backed up later', async () => {
    expect(await read({ machine: 'B' })).toBe(idOf(APP_ON_B, night(21)));
    expect(w.said).toEqual([
      `Snapshot ${idOf(APP_ON_B, night(21))}: shop (the app) on B, taken ${night(21)}.`,
    ]);
    expect(w.asked).toEqual([]);
  });

  it('a command without a machine takes the one the config has it on', async () => {
    expect(await read()).toBe(idOf(APP_ON_B, night(21)));
  });

  it('a fork is named by its tag, and gets its own', async () => {
    expect(await read({ key: 'shop:pre-cve', guid: 'fork' })).toBe(
      idOf(FORK_ON_B, night(21, '03'))
    );
    expect(w.said[0]).toContain('shop:pre-cve (a fork) on B');
  });

  it('the old machine is named on purpose: its image, and it is said that this is not its place', async () => {
    expect(await read({ machine: 'A' })).toBe(idOf(OLD_ON_A, night(24)));
    expect(w.said[0]).toContain('on A, which is not its place in the config');
  });

  it('the machine is dead: its backups are found all the same, for the account knows them', async () => {
    const askMachine = vi.fn();
    expect(await read({ machine: 'B', askMachine })).toBe(idOf(APP_ON_B, night(21)));
    expect(askMachine).not.toHaveBeenCalled();
  });
});

describe('nothing fits, or more than one', () => {
  const list =
    /2026.*shop \(the app\) on B[\s\S]*shop:pre-cve \(a fork\) on B[\s\S]*shop \(the app\) on A, which is not its place/;

  it('--any-stream lists every line with repository, machine and time, and reads nothing', async () => {
    await expect(read({ machine: 'B' }, NOW, { anyLine: true })).rejects.toThrow(list);
    expect(w.said).toEqual([]);
  });

  it('at a terminal the person chooses from that list', async () => {
    Object.assign(w, { person: true, choice: idOf(FORK_ON_B, night(21, '03')) });
    expect(await read({ machine: 'B' }, NOW, { anyLine: true })).toBe(w.choice);
    expect(w.asked[0]).toMatch(list);
    expect(w.said[0]).toContain('shop:pre-cve (a fork) on B');
  });

  it('the person chooses none: nothing is read', async () => {
    w.person = true;
    await expect(read({ machine: 'B' }, NOW, { anyLine: true })).rejects.toThrow(
      'No snapshot was chosen'
    );
  });

  it('an agent gets the list, and does not choose', async () => {
    Object.assign(w, { person: true, agent: true, choice: idOf(FORK_ON_B, night(21, '03')) });
    await expect(read({ machine: 'B' }, NOW, { anyLine: true })).rejects.toThrow(list);
    expect(w.asked).toEqual([]);
  });

  it('only one line in the whole family, and it is the named one: --any-stream takes it', async () => {
    w.streams = [APP_ON_B];
    expect(await read({ machine: 'B' }, NOW, { anyLine: true })).toBe(idOf(APP_ON_B, night(21)));
  });

  it('only a fork has a backup: no relative is taken for the app', async () => {
    w.streams = [FORK_ON_B];
    await expect(read()).rejects.toThrow(
      /"shop" has no backup of its own[\s\S]*shop:pre-cve \(a fork\)/
    );
    await expect(read({}, NOW, { anyLine: true })).rejects.toThrow('shop:pre-cve (a fork)');
  });

  it('it was moved, and has no backup from its new machine yet: the old one is offered, and not taken', async () => {
    w.streams = [OLD_ON_A];
    for (const named of [{}, { machine: 'B' }]) {
      await expect(read(named)).rejects.toThrow(
        /has no backup from[\s\S]*on A, which is not its place/
      );
    }
  });

  it('a time before the move: the old machine is offered', async () => {
    await expect(read({ machine: 'B' }, night(5))).rejects.toThrow(
      /no backup that early from "B"[\s\S]*2026-12-01T02:00:00.000Z {2}shop \(the app\) on A/
    );
  });

  it('nothing at all', async () => {
    w.streams = [];
    await expect(read()).rejects.toThrow('has no backup of its own');
  });
});

describe('an id says exactly which', () => {
  const fork = idOf(FORK_ON_B, night(21, '03'));
  const old = idOf(OLD_ON_A, night(24));

  it('of the named repository: it is said whose it is, and read', async () => {
    const id = idOf(APP_ON_B, night(20));
    expect(await read({ machine: 'B' }, id)).toBe(id);
    expect(w.said).toEqual([`Snapshot ${id}: shop (the app) on B, taken ${night(20)}.`]);
  });

  it.each([
    ['of a fork', fork, 'a backup of "shop"'],
    ['of the image kept on the old machine', old, 'a backup of "shop" from "B"'],
  ])('%s: a person is asked, and may agree', async (_name, id, what) => {
    w.person = true;
    expect(await read({ machine: 'B' }, id)).toBe(id);
    expect(w.asked).toEqual([`This is not ${what}. Use it all the same?`]);
    w.agrees = false;
    await expect(read({ machine: 'B' }, id)).rejects.toThrow('Nothing was read');
  });

  it('of a fork, in a script: refused, unless the script says that it means it', async () => {
    await expect(read({ machine: 'B' }, fork)).rejects.toThrow('not a backup of "shop"');
    expect(await read({ machine: 'B' }, fork, { anyLine: true })).toBe(fork);
    expect(w.said.at(-1)).toContain('shop:pre-cve (a fork)');
  });

  it('of a fork, for an agent: refused, also with the flag; it names the fork instead', async () => {
    Object.assign(w, { person: true, agent: true });
    await expect(read({ machine: 'B' }, fork, { anyLine: true })).rejects.toThrow(
      'question for the person'
    );
    expect(await read({ key: 'shop:pre-cve', guid: 'fork', machine: 'B' }, fork)).toBe(fork);
  });

  it('an id the account does not have', async () => {
    await expect(read({}, '20200101T000000Z-0000000000000000')).rejects.toThrow('has no snapshot');
  });
});

describe('what the config does not know', () => {
  it('a config of rdc 4.0.1 has no machine codes: the machine itself says which line is its own', async () => {
    w.codes = {};
    const askMachine = () => Promise.resolve(idOf(APP_ON_B, night(20)));
    expect(await read({ machine: 'B', askMachine })).toBe(idOf(APP_ON_B, night(21)));
  });

  it('the same, and the machine is dead: nothing is guessed', async () => {
    w.codes = {};
    const askMachine = () => Promise.resolve(undefined);
    await expect(read({ machine: 'B', askMachine })).rejects.toThrow(
      /does not know the machine code of "B" yet[\s\S]*not in this config \(code-/
    );
  });

  it('a deleted fork is named by its GUID', async () => {
    w.names = { app: 'shop:latest' };
    await expect(read({}, NOW, { anyLine: true })).rejects.toThrow(
      'not in this config (fork) (a fork)'
    );
  });
});

describe('a machine is its code, not its name', () => {
  it('two names of one machine: the other name does not make it another machine', async () => {
    w.codes = { A: ['code-a'], B: ['code-b'], B2: ['code-b'] };
    for (const machine of ['B', 'B2']) {
      expect(await read({ machine })).toBe(idOf(APP_ON_B, night(21)));
    }
    expect(w.said.join()).not.toContain('not its place');
  });

  it('installed anew: what it stores now counts, and what it stored before is offered only for a time before', async () => {
    const before = line('app', 'code-b0', [night(2), night(10)]);
    w.streams = [APP_ON_B, before];
    w.codes = { B: ['code-b', 'code-b0'] };
    for (const named of [{ machine: 'B' }, {}]) {
      expect(await read(named)).toBe(idOf(APP_ON_B, night(21)));
    }
    await expect(read({ machine: 'B' }, night(12))).rejects.toThrow(
      /no backup that early[\s\S]*on B, before it was installed anew/
    );
    w.streams = [before];
    expect(await read({ machine: 'B' })).toBe(idOf(before, night(10)));
  });

  it('a repository on a named datastore is on the machine that has it', async () => {
    w.places = { 'shop:latest': { datastore: 'fast' } };
    expect(await read()).toBe(idOf(APP_ON_B, night(21)));
  });
});

/**
 * An app that was made with `backup restore`. Its first licence is for the lineage it came from, and so are its first backups; the
 * later ones are in its own.
 */
describe('an app that was restored from another one', () => {
  const EARLY: Stream = {
    ...line('app2', 'code-b', [night(10), night(12)]),
    replaced: true,
  };
  const OWN: Stream = {
    ...line('app2', 'code-b', [night(15), night(20)]),
    ...{ lineage: 'app2', replaced: false },
  };
  const RESTORED = { key: 'shop2', guid: 'app2', lineage: 'app2' };
  /** A config of an older rdc has it in the lineage of its source for good. */
  const configs = [RESTORED, { ...RESTORED, lineage: LINEAGE }];
  const WORDS = 'earlier backups, stored with those of the app it was restored from';
  beforeEach(() => {
    w.streams = [APP_ON_B, EARLY, OWN];
    Object.assign(w.names, { app2: 'shop2:latest' });
    Object.assign(w.places, { 'shop2:latest': 'B' });
  });

  it.each(configs)(
    'the newest is its own, and nobody is asked (config: $lineage)',
    async (named) => {
      for (const machine of [undefined, 'B']) {
        expect(await read({ ...named, machine })).toBe(idOf(OWN, night(20)));
        expect(w.lineage).toBe('app2');
      }
      expect(w.said.at(-1)).toBe(
        `Snapshot ${idOf(OWN, night(20))}: shop2 (the app) on B, taken ${night(20)}.`
      );
      expect(w.asked).toEqual([]);
    }
  );

  it.each(configs)(
    'the state from before is found by its own name, and it is said where it lies (config: $lineage)',
    async (named) => {
      expect(await read({ ...named, machine: 'B' }, night(13))).toBe(idOf(EARLY, night(12)));
      expect(w.lineage).toBe(LINEAGE);
      expect(w.said).toEqual([
        `Snapshot ${idOf(EARLY, night(12))}: shop2 (the app) on B, ${WORDS}, taken ${night(12)}.`,
      ]);
      expect(w.asked).toEqual([]);
    }
  );

  it('its licence went back and forth: the state of a time is the last one before it, wherever it lies', async () => {
    w.streams = [{ ...EARLY, taken: [night(10), night(18)] }, OWN];
    expect(await read(RESTORED, night(19))).toBe(idOf(EARLY, night(18)));
    expect(await read(RESTORED, night(17))).toBe(idOf(OWN, night(15)));
  });

  it('the id of an early one is its own: read, and nobody is asked', async () => {
    const id = idOf(EARLY, night(10));
    expect(await read({ ...RESTORED, machine: 'B' }, id)).toBe(id);
    expect([w.lineage, w.asked]).toEqual([LINEAGE, []]);
  });

  it('the id of the app it came from is not its own, although it lies beside its early ones', async () => {
    await expect(read({ ...RESTORED, machine: 'B' }, idOf(APP_ON_B, night(21)))).rejects.toThrow(
      'not a backup of "shop2"'
    );
  });

  it('before its first backup there is none: the app it came from is not taken for it', async () => {
    w.streams = [{ ...APP_ON_B, taken: [night(1)] }, EARLY, OWN];
    await expect(read({ ...RESTORED, machine: 'B' }, night(5))).rejects.toThrow(
      '"shop2" has no backup that early from "B"'
    );
  });

  it.each([
    ['browse', { command: 'browse' as const }],
    ['check', { command: 'check' as const }],
    ['restore of a path', { command: 'restore' as const, withItsLicence: true }],
  ])(
    '%s cannot read the early ones with its licence: refused, with both ways that can',
    async (_name, how) => {
      const id = idOf(EARLY, night(12));
      const named = { ...RESTORED, ...how, machine: 'B' };
      for (const at of [night(13), id]) {
        const refused = read(named, at);
        await expect(refused).rejects.toThrow('does not open them');
        await expect(refused).rejects.toThrow(
          `rdc backup restore shop2@B -m <machine> --as <name> --at ${id}, or rdc backup download shop2 --store --to <directory> --at ${id}`
        );
      }
      expect(await read(named)).toBe(idOf(OWN, night(20)));
    }
  );

  it.each(configs)(
    'an older server has one line for it, and does not say more: that one is read, and is no fork (config: $lineage)',
    async (named) => {
      w.streams = [APP_ON_B, { ...EARLY, replaced: undefined }];
      expect(await read(named)).toBe(idOf(EARLY, night(12)));
      expect(w.lineage).toBe(LINEAGE);
      expect(w.said).toEqual([
        `Snapshot ${idOf(EARLY, night(12))}: shop2 (the app) on B, taken ${night(12)}.`,
      ]);
      // Nothing tells the server's client that its licence has changed, so it reads as before.
      expect(await read({ ...named, command: 'browse', machine: 'B' })).toBe(
        idOf(EARLY, night(12))
      );
    }
  );

  it('no machine code in the config: the machine says one id, and its earlier backups are from it as well', async () => {
    w.codes = {};
    const askMachine = () => Promise.resolve(idOf(OWN, night(20)));
    expect(await read({ ...RESTORED, machine: 'B', askMachine }, night(13))).toBe(
      idOf(EARLY, night(12))
    );
  });

  it('--any-stream lists both, and says which is which', async () => {
    const listed = read({ ...RESTORED, lineage: LINEAGE }, NOW, { anyLine: true });
    await expect(listed).rejects.toThrow(`shop2 (the app) on B, ${WORDS}\n`);
    await expect(listed).rejects.toThrow(
      `${idOf(OWN, night(20))}  ${night(20)}  shop2 (the app) on B`
    );
  });

  it('the app it came from is read as before', async () => {
    expect(await read({ machine: 'B' })).toBe(idOf(APP_ON_B, night(21)));
    await expect(read({ machine: 'B' }, idOf(EARLY, night(12)))).rejects.toThrow(
      'not a backup of "shop"'
    );
  });

  it('a listing tells all of it from a fork, and says what lies elsewhere', async () => {
    const owners = await ownersByStream();
    for (const [stream, isReplaced] of [
      [EARLY, true],
      [OWN, false],
    ] as const) {
      expect(owners?.get(streamId(stream))).toMatchObject({
        ...{ repository: 'shop2', isFork: false, isReplaced },
      });
    }
    expect(await backupsElsewhere('app2', 'app2')).toEqual([
      { machine: 'B', machineName: 'B', isEarly: true, newest: idOf(EARLY, night(12)) },
    ]);
    expect(await backupsElsewhere(LINEAGE, 'app')).toEqual([]);
    expect(await otherLineageOf(RESTORED, idOf(EARLY, night(12)))).toBe(LINEAGE);
  });
});

describe('a listing of the family', () => {
  it('tells a fork under `latest` from the app under another tag', async () => {
    const app = { repositoryGuid: 'app' };
    const copy = { repositoryGuid: FORK_ON_B.repositoryGuid, grandGuid: 'app', parentGuid: 'app' };
    rememberFamilies({ desk: { grand: 'live', tags: { live: app, latest: copy } } });
    w.names = { app: 'desk:live', [FORK_ON_B.repositoryGuid]: 'desk:latest' };
    const owners = await ownersByStream();
    expect(owners?.get(streamId(APP_ON_B))).toMatchObject({
      repository: 'desk:live',
      isFork: false,
    });
    expect(owners?.get(streamId(FORK_ON_B))).toMatchObject({
      ...{ repository: 'desk:latest', isFork: true },
    });
    rememberFamilies(undefined);
  });

  it('says whose each snapshot is: the fork, and the old image, are told from the app', async () => {
    const owners = await ownersByStream();
    const of = (s: Stream) => owners?.get(streamId(s));
    expect(of(APP_ON_B)).toMatchObject({ repository: 'shop', machine: 'B', isOldPlace: false });
    expect(of(FORK_ON_B)).toMatchObject({ repository: 'shop:pre-cve', isFork: true });
    expect(of(OLD_ON_A)).toMatchObject({ repository: 'shop', machine: 'A', isOldPlace: true });
  });

  it('names neither another app nor another machine to a connection with a limit on machines', async () => {
    const at = (machine: string, tag: string, repositoryGuid: string) => ({
      ...{ grand: tag, placement: { machine }, tags: { [tag]: { repositoryGuid } } },
    });
    const config = {
      resources: {
        machines: { A: {}, B: {} },
        repositories: { shop: at('B', 'latest', 'app'), other: at('A', 'qa', 'fork') },
      },
    };
    w.names = { app: 'shop:latest', fork: 'other:qa' };
    w.places = { 'shop:latest': 'B', 'other:qa': 'A' };
    const context = {
      ...{ output: createOutputState(), stdout: [], stderr: [], limits: { machines: ['B'] } },
      config: createRequestConfigScope(config as unknown as RdcConfig),
    };
    const owners = await runInRequestContext(context, ownersByStream);
    const of = (s: Stream) => owners?.get(streamId(s));
    expect(of(APP_ON_B)).toMatchObject({ repository: 'shop', machine: 'B' });
    expect(of(FORK_ON_B)).toMatchObject({ repository: 'another app', machine: 'B' });
    expect(of(OLD_ON_A)).toMatchObject({ repository: 'shop', machine: 'another machine' });
  });
});

describe('several stores', () => {
  const copy = line('app', 'code-b', [night(20)], 'office');
  beforeEach(
    () => void (w.streams = [APP_ON_B, FORK_ON_B, copy, line('fork', 'code-b', [night(23)], 'usb')])
  );

  it('a store that has only a copy of the same line gives its own snapshot', async () => {
    expect(await read({ machine: 'B' }, NOW, {}, 'office')).toBe(idOf(copy, night(20)));
  });

  it('they are tried by what they have of this line, and not by the ranking of the family', async () => {
    // The account puts the store first where a fork has just written.
    w.ranked = ['usb', 'office', 'home'];
    expect(await order()).toEqual(['home', 'office']);
    // The same snapshot in two stores: where it was verified comes first.
    w.streams = [
      { ...APP_ON_B, id: 'same' },
      { ...APP_ON_B, storeId: 'office', id: 'same' },
    ];
    expect(await order()).toEqual(['office', 'home']);
    w.ranked = ['home', 'office'];
    expect(await order()).toEqual(['home', 'office']);
  });

  it('a store that holds only the fork has nothing for the app', async () => {
    await expect(read({ machine: 'B' }, NOW, {}, 'usb')).rejects.toThrow(
      'has no backup of shop (the app)'
    );
  });
});
