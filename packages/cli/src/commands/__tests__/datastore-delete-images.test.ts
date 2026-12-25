/**
 * `datastore delete` destroys every image inside (finding #dc29a962): it is refused, --force or not, while the
 * datastore holds one the current config does not name, or when its images cannot be listed.
 */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from './job-deps.js';

const OWN = '11111111-1111-4111-8111-111111111111';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const m = vi.hoisted(() => ({
  listing: undefined as unknown,
  mounted: true as boolean | undefined,
  mounts: [] as string[],
  direct: [] as string[],
  forgotten: [] as string[],
  state: {} as Record<string, unknown>,
  own: [] as string[],
}));

vi.mock('../../services/config/config-datastores.js', () => ({
  at: (state: Record<string, unknown>, ref: string) => state[ref],
  childDatastores: () => Promise.resolve([]),
  forgetDatastore: (ref: string) => {
    m.forgotten.push(ref);
    return Promise.resolve();
  },
  getDatastore: () => Promise.resolve({}),
  listDatastoreState: () => Promise.resolve(m.state),
  reposInDatastore: () => Promise.resolve(m.own),
  setDatastoreState: () => Promise.resolve(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({}),
    getLocalConfig: () => Promise.resolve({ machines: { m1: { ip: '1.2.3.4' } } }),
    listRepositories: () =>
      Promise.resolve([{ name: 'app:latest', config: { repositoryGuid: OWN } }]),
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: { functionName: string; commandKind?: { args: { datastore: string } } }) => {
      if (call.functionName === 'datastore_list') {
        const record = { name: 'pg:t1', mountPath: '/mnt/rediacc-ds/pg-t1', mounted: m.mounted };
        return Promise.resolve({ success: true, stdout: JSON.stringify([record]) });
      }
      if (call.functionName !== 'list-all') {
        m.direct.push(call.functionName);
        return Promise.resolve({ success: true, stdout: '' });
      }
      m.mounts.push(call.commandKind?.args.datastore ?? '');
      return Promise.resolve(
        m.listing === undefined
          ? { success: false, exitCode: 255, error: 'ssh: no route to host' }
          : { success: true, exitCode: 0, stdout: JSON.stringify(m.listing) }
      );
    },
  }),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), print: vi.fn() },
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

async function remove(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', 'delete', 'pg:t1', '-y', ...flags]);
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

  it('a detached datastore: only its record goes, so nothing is listed', async () => {
    m.state = {};
    await remove();
    expect([m.mounts, jobs, m.forgotten]).toEqual([[], [], ['pg:t1']]);
  });
});
