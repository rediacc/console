/**
 * `datastore delete` destroys every image inside (finding #dc29a962): it is refused, --force or not, while the
 * datastore holds one the current config does not name, or when its images cannot be listed.
 */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from './job-deps.js';

const OWN = '11111111-1111-4111-8111-111111111111';
const FOREIGN = '33333333-3333-4333-8333-333333333333';
const APP = '44444444-4444-4444-8444-444444444444';

const m = vi.hoisted(() => ({
  listing: undefined as unknown,
  mounted: true as boolean | undefined,
  mounts: [] as string[],
  direct: [] as string[],
  forgotten: [] as string[],
  state: {} as Record<string, unknown>,
  own: [] as string[],
  names: {} as Record<string, string>,
  /** The machine that the config has them on; none without one. */
  home: undefined as string | undefined,
  backend: {} as Record<string, string>,
  agent: false,
  answer: false,
  asked: [] as string[],
  said: [] as string[],
  aside: [] as unknown[],
  /** What renet says of everything that lies in the datastore. */
  all: undefined as unknown,
  /** The mounts that were asked for copies put aside. */
  lookedAside: [] as unknown[],
}));

/** What `list-all` answers for these sections. */
const listed = vi.hoisted(() => (sections: string) => {
  const everything = { repositories: null, all_repositories: m.all };
  const answer = sections === 'all-repositories' ? everything : m.listing;
  return Promise.resolve(
    answer === undefined
      ? { success: false, exitCode: 255, error: 'ssh: no route to host' }
      : { success: true, exitCode: 0, stdout: JSON.stringify(answer) }
  );
});

/** A renet function that is no listing of images. */
const called = vi.hoisted(() => (name: string, mount: string | undefined) => {
  if (name !== 'repository_put_aside_list') {
    m.direct.push(name);
    return Promise.resolve({ success: true, stdout: '' });
  }
  m.lookedAside.push(mount);
  const answer = { put_aside: m.aside, push_refused: [] };
  return Promise.resolve({ success: true, stdout: JSON.stringify(answer) });
});

vi.mock('../../services/config/config-datastores.js', () => ({
  at: (state: Record<string, unknown>, ref: string) => state[ref],
  childDatastores: () => Promise.resolve([]),
  forgetDatastore: (ref: string) => {
    m.forgotten.push(ref);
    return Promise.resolve();
  },
  getDatastore: () => Promise.resolve({ backend: m.backend }),
  listDatastoreState: () => Promise.resolve(m.state),
  reposInDatastore: () => Promise.resolve(m.own),
  setDatastoreState: () => Promise.resolve(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({}),
    getLocalConfig: () => Promise.resolve({ machines: { m1: { ip: '1.2.3.4' } } }),
    listRepositories: () =>
      Promise.resolve(
        Object.entries(m.names).map(([repositoryGuid, name]) => ({
          name,
          config: { repositoryGuid, ...(m.home && { placement: { machine: m.home } }) },
        }))
      ),
  },
}));
/** The datastore in the machine's registry, which keeps it after the detach. */
function registryRow() {
  const state = jobs.includes('datastore_detach') ? 'detached' : 'attached';
  const at = { mountPath: '/mnt/rediacc-ds/pg-t1', mounted: m.mounted };
  return { name: 'pg:t1', datastoreId: 'd1', state, ...at };
}

vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: {
      functionName: string;
      datastore?: string;
      commandKind?: { args: { datastore: string; sections: string } };
    }) => {
      if (call.functionName === 'datastore_list') {
        return Promise.resolve({ success: true, stdout: JSON.stringify([registryRow()]) });
      }
      if (call.functionName === 'repository_list') {
        return Promise.resolve({ success: true, stdout: '[]' });
      }
      if (!call.commandKind) return called(call.functionName, call.datastore);
      m.mounts.push(call.commandKind.args.datastore);
      return listed(call.commandKind.args.sections);
    },
  }),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: (line: string) => m.said.push(line),
    warn: vi.fn(),
    print: vi.fn(),
  },
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    m.asked.push(question);
    return Promise.resolve(m.answer);
  },
  askInPerson: (question: string) => {
    m.asked.push(question);
    return Promise.resolve(m.answer);
  },
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { registerDatastoreCommands } from '../datastore.js';

const listing = (guids: string[]) => ({ repositories: guids.map((name) => ({ name })) });

let jobs: string[];
let restore: () => void;

beforeEach(() => {
  jobs = [];
  m.listing = listing([OWN]);
  m.mounted = true;
  m.mounts = [];
  m.direct = [];
  m.forgotten = [];
  m.state = { 'pg:t1': { attachedTo: 'm1' } };
  m.own = [];
  m.names = { [OWN]: 'app:latest' };
  m.home = undefined;
  m.backend = { kind: 'rbd', pool: 'rbd', image: 'pg-t1' };
  m.agent = false;
  m.answer = false;
  m.asked = [];
  m.said = [];
  m.aside = [];
  m.all = { repositories: [] };
  m.lookedAside = [];
  restore = installJobDeps((options) => {
    jobs.push(options.functionName);
    return Promise.resolve({
      success: true,
      exitCode: 0,
      durationMs: 1,
      state: 'succeeded' as const,
      stdout: '',
    });
  });
});
afterEach(() => restore());

const remove = (...flags: string[]): Promise<void> => run('-y', ...flags);

async function run(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', 'delete', 'pg:t1', ...flags]);
}

async function refused(reason: RegExp): Promise<void> {
  for (const flags of [[], ['--force']]) {
    await expect(remove(...flags)).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(reason),
    });
  }
  // Not even the detach ran.
  expect([jobs, m.direct, m.forgotten]).toEqual([[], [], []]);
}

describe('datastore delete is refused', () => {
  it('for an image this config does not name, read from the mount of that datastore', async () => {
    m.listing = listing([OWN, FOREIGN]);
    await refused(new RegExp(`m1 holds 1 repository image.*${FOREIGN}.*nothing was deleted`));
    expect(new Set(m.mounts)).toEqual(new Set(['/mnt/rediacc-ds/pg-t1']));
  });

  it('for an app that the config has on another machine, which does not have it', async () => {
    m.home = 'm2';
    await refused(/"m1" holds what this config has on another machine: "app".*on "m2"/);
  });

  it('for a copy that a transfer put aside in it', async () => {
    m.aside = [
      { name: OWN, path: 'x', written: '2026-12-24T22:10:00.123Z', allocated: 41 * 1024 ** 3 },
    ];
    await refused(/pg:t1" on m1 holds 1 copy.*app:latest.*Nothing was deleted.*pg-t1'/);
    expect(new Set(m.lookedAside)).toEqual(new Set(['/mnt/rediacc-ds/pg-t1']));
  });

  it('for a Kubernetes repository this config does not name, or when nobody can tell', async () => {
    m.all = {
      repositories: [
        { guid: OWN, kubernetes: true },
        { guid: APP, repo_name: 'shop', kubernetes: true, cluster: 'c1' },
      ],
    };
    await refused(
      new RegExp(
        `pg:t1" on m1 holds 1 Kubernetes.*: ${APP} \\(shop, cluster c1\\).*Nothing was deleted; --force`
      )
    );
    expect(new Set(m.mounts)).toEqual(new Set(['/mnt/rediacc-ds/pg-t1']));
    m.all = {
      repositories: [{ guid: OWN, repo_name: 'old', kubernetes: false, deleted: true }],
    };
    await refused(/pg:t1" on m1 holds 1 app\(s\) that were deleted.*\(old\).*Nothing was deleted/);
    m.all = { repositories: [], error: 'repos: EIO' };
    await refused(/repos: EIO/);
    m.all = undefined;
    await refused(/cannot be said.*rdc machine setup m1/);
  });

  it('when the listing fails, or read a path nothing is mounted on', async () => {
    m.listing = undefined;
    await refused(/no route to host/);
    m.listing = listing([]);
    m.mounted = false;
    await refused(/not mounted or cannot be read/);
  });
});

it('datastore delete is refused by a renet too old to say whether the datastore is mounted', async () => {
  m.listing = listing([]);
  m.mounted = undefined;
  await refused(/too old.*rdc machine setup m1/);
});

describe('control: datastore delete goes through', () => {
  it.each([
    ['an empty datastore', [], []],
    ['repositories of this config, with --force as before', [OWN], ['--force']],
  ])('%s', async (_what, guids, flags) => {
    m.listing = listing(guids);
    m.own = guids.length > 0 ? ['app'] : [];
    await remove(...flags);
    expect(jobs).toEqual(['datastore_detach']);
    expect(m.direct).toEqual(['datastore_delete']);
    expect(m.forgotten).toEqual(['pg:t1']);
  });
});

describe('the question before a datastore is deleted', () => {
  const FORK = '55555555-5555-4555-8555-555555555555';

  it('names the apps and forks the machine lists, and what becomes of their backups', async () => {
    m.names = { [OWN]: 'app:latest', [FORK]: 'app:test', [APP]: 'elsewhere:latest' };
    m.listing = listing([FORK, OWN]);
    await run('--force');
    expect(m.asked).toEqual([
      expect.stringMatching(
        /"pg:t1" on m1\. It holds app, app:test\. Their backups in the cloud stay\. Backups that lie in this datastore go with it\. DELETE IT FOR GOOD/
      ),
    ]);
    // Nobody said yes.
    expect([jobs, m.direct, m.forgotten]).toEqual([[], [], []]);
  });

  it('names five and counts the others, a Kubernetes one among them', async () => {
    const guids = [1, 2, 3, 4, 5, 6].map(
      (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`
    );
    m.names = Object.fromEntries(guids.map((guid, i) => [guid, `a${i}:latest`]));
    m.listing = listing(guids.slice(0, 5));
    m.all = { repositories: [{ guid: guids[5], kubernetes: true }] };
    await run('--force');
    expect(m.asked[0]).toContain('It holds a0, a1, a2, a3, a4 and 1 more.');
  });

  it('calls one empty only by the list of the machine', async () => {
    m.listing = listing([]);
    m.answer = true;
    await run();
    expect(m.asked[0]).toContain('No app and no fork is in it.');
    expect(m.direct).toEqual(['datastore_delete']);
  });

  it('is not asked when the delete is refused anyway', async () => {
    m.listing = listing([FOREIGN]);
    await expect(run('--force')).rejects.toMatchObject({ exitCode: 12 });
    expect(m.asked).toEqual([]);
  });
});

describe('datastore delete of a detached datastore, which nobody can look into', () => {
  beforeEach(() => {
    m.state = {};
  });

  it('is refused and names the way to delete it and the way to forget it', async () => {
    await refused(
      /nobody could look into datastore "pg:t1" \(rbd\/pg-t1\).*attach pg:t1 --to <machine>.*--forget-record.*data on rbd\/pg-t1 stays/
    );
    m.backend = { kind: 'local', machine: 'm1', path: '/mnt/rediacc-ds/pg' };
    await refused(/attach pg:t1 --to m1.*data on m1:\/mnt\/rediacc-ds\/pg stays/);
    expect(m.said).toEqual([]);
  });

  it('--forget-record asks a person, whatever -y says, and calls nothing deleted', async () => {
    await remove('--forget-record');
    expect(m.asked).toEqual([expect.stringMatching(/Only the record.*data on rbd\/pg-t1 stays/)]);
    expect(m.forgotten).toEqual([]);
    m.answer = true;
    await remove('--forget-record');
    expect([m.forgotten, jobs, m.direct]).toEqual([['pg:t1'], [], []]);
    expect(m.said).toEqual([
      expect.stringMatching(/Nothing was deleted: the data on rbd\/pg-t1 stays/),
    ]);
  });

  it('--forget-record is refused for an AI agent, and for an attached datastore', async () => {
    m.answer = true;
    m.agent = true;
    await expect(remove('--forget-record')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      message: expect.stringMatching(/for a person to decide/),
    });
    m.agent = false;
    m.state = { 'pg:t1': { attachedTo: 'm1' } };
    await expect(remove('--forget-record')).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(/attached to m1/),
    });
    expect([m.asked, m.forgotten, jobs]).toEqual([[], [], []]);
  });
});
