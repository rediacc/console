/**
 * `rdc backup download --store` keeps one image per snapshot. Every download used to go to `<name>.<tag>.img`, and an
 * image already there was turned into the snapshot asked for, so three old snapshots fetched into one folder left only
 * the last one, without a word. The command runs against real files; only the account and renet are stand-ins, and
 * the renet stand-in adopts an existing destination the way `renet backup fetch-image` does.
 */
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const MON = '20261201T030000Z-aaaaaaaa00000001';
const TUE = '20261202T030000Z-bbbbbbbb00000002';
const WED = '20261203T030000Z-cccccccc00000003';
const LUKS = Buffer.from([0x4c, 0x55, 0x4b, 0x53, 0xba, 0xbe]);

const h = vi.hoisted(() => ({
  out: '',
  said: [] as string[],
  json: false,
  /** How the renet stand-in ends: 'ok', 'killed' half way, or 'refused' before it touches a file. */
  end: 'ok' as 'ok' | 'killed' | 'refused',
  /** The content each run found to start from, '' for none. */
  bases: [] as string[],
  /** The snapshot each store answers a time with. */
  newest: {} as Record<string, string>,
  stores: ['home'],
  failStore: undefined as string | undefined,
}));

const text = (file: string) => readFileSync(file).subarray(LUKS.length).toString();
const image = (content: string) => Buffer.concat([LUKS, Buffer.from(content)]);

/** What `renet backup fetch-image` does with files (private/renet/cmd/renet/backup_fetch_image.go). */
function renet(
  _bin: string,
  args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  const dest = args[args.indexOf('--dest') + 1];
  const snapshot = args[args.indexOf('--snapshot') + 1];
  const partial = `${dest}.partial`;
  const failed = (reason: string) =>
    Promise.resolve({
      code: 1,
      stdout: `${JSON.stringify({ status: 'failed', reason, ...(existsSync(partial) ? { partial } : {}) })}\n`,
      stderr: '',
    });
  if (h.end === 'refused') return failed('grant refused');
  if (!existsSync(partial) && existsSync(dest)) renameSync(dest, partial);
  h.bases.push(existsSync(partial) ? text(partial) : '');
  if (h.end === 'killed') {
    writeFileSync(partial, image(`half of ${snapshot}`));
    return failed('killed');
  }
  writeFileSync(partial, image(snapshot));
  renameSync(partial, dest);
  return Promise.resolve({
    code: 0,
    stdout: `${JSON.stringify({ status: 'fetched', snapshotId: snapshot, bytesFetched: 1 })}\n`,
    stderr: '',
  });
}

vi.mock('../backup-image-deps.js', async (orig) => ({
  ...(await orig<typeof import('../backup-image-deps.js')>()),
  withInterrupt: (run: (signal: AbortSignal) => unknown) => run(new AbortController().signal),
  realStoreFetchDeps: () => ({
    resolveLineage: () => Promise.resolve('lineage'),
    snapshotsOf: (_ref: string, at: string) =>
      Promise.resolve((store: string) => Promise.resolve(h.newest[store] ?? at)),
    mintSession: (_l: string, store?: string) =>
      (store ?? 'home') === h.failStore
        ? Promise.reject(Object.assign(new Error('bad gateway'), { status: 502 }))
        : Promise.resolve({ token: 't', lineageGuid: 'lineage' }),
    pickStores: () => Promise.resolve({ stores: h.stores, explicit: false }),
    apiBase: () => 'https://account.example',
    renetPath: () => Promise.resolve('renet'),
    runRenet: renet,
    readHead: (file: string, length: number) =>
      Promise.resolve(readFileSync(file).subarray(0, length)),
    now: () => new Date('2026-12-23T12:00:00Z'),
  }),
}));
// Whether the name is in the config: backup-named.test.ts.
vi.mock('../backup-named.js', () => ({ assertNamesTheApp: () => Promise.resolve() }));
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: () =>
    Promise.resolve({ name: 'mail', tag: 'latest', repoKey: 'mail:latest' }),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => (h.json ? 'json' : 'table'),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: (s: string) => h.said.push(s), warn: (s: string) => h.said.push(s) },
}));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<typeof import('../../services/core/request-context.js')>()),
  writeStdout: (s: string) => {
    h.out += s;
  },
}));

const { registerBackupImageCommands } = await import('../backup-image.js');

let dir: string;
const file = (name: string) => join(dir, name);
const images = () =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.img'))
    .sort();

async function download(...args: string[]): Promise<void> {
  const backup = new Command('backup').exitOverride();
  registerBackupImageCommands(backup);
  await backup.parseAsync(['download', 'mail', '--store', '--to', dir, ...args], { from: 'user' });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'store-files-'));
  Object.assign(h, {
    out: '',
    said: [],
    json: false,
    end: 'ok',
    bases: [],
    newest: {},
    stores: ['home'],
    failStore: undefined,
  });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('backup download --store, one image per snapshot', () => {
  it('keeps three snapshots fetched into one folder', async () => {
    for (const at of [MON, TUE, WED]) await download('--at', at);
    expect(images().map((f) => text(file(f)))).toEqual([MON, TUE, WED]);
    expect(h.bases).toEqual(['', '', '']);
  });

  it('names the image after the repository, tag, date and short id, and prints that path', async () => {
    await download('--at', MON);
    expect(images()).toEqual(['mail.latest.20261201T030000Z-aaaaaaaa.img']);
    expect(h.out).toContain(file('mail.latest.20261201T030000Z-aaaaaaaa.img'));
  });

  it('leaves an image from before this naming alone', async () => {
    writeFileSync(file('mail.latest.img'), image('old'));
    await download('--at', MON);
    expect(text(file('mail.latest.img'))).toBe('old');
  });

  it('resumes the same snapshot from its own partial file, past another one interrupted', async () => {
    h.end = 'killed';
    await expect(download('--at', MON)).rejects.toThrow(/partial/);
    await expect(download('--at', TUE)).rejects.toThrow(/partial/);
    h.end = 'ok';
    await download('--at', MON);
    expect(h.bases).toEqual(['', '', `half of ${MON}`]);
    expect(images().map((f) => text(file(f)))).toEqual([MON]);
  });

  it('fetching a snapshot again starts from its own complete image', async () => {
    await download('--at', MON);
    await download('--at', MON);
    expect(h.bases).toEqual(['', MON]);
    expect(images()).toHaveLength(1);
  });

  it('names the image after the snapshot of the store that served, not of the one that failed', async () => {
    Object.assign(h, { stores: ['eu-west', 'home'], newest: { 'eu-west': WED, home: TUE } });
    h.failStore = 'eu-west';
    await download();
    expect(images()).toEqual(['mail.latest.20261202T030000Z-bbbbbbbb.img']);
  });

  it('refuses a file of that name which is no repository image', async () => {
    writeFileSync(file('mail.latest.20261201T030000Z-aaaaaaaa.img'), 'notes');
    await expect(download('--at', MON)).rejects.toThrow(/LUKS/);
    expect(readFileSync(file('mail.latest.20261201T030000Z-aaaaaaaa.img'), 'utf8')).toBe('notes');
  });
});

describe('backup download --store --update <file>', () => {
  const monday = 'mail.latest.20261201T030000Z-aaaaaaaa.img';

  it('turns the named image into the snapshot, and names both snapshots', async () => {
    await download('--at', MON);
    await download('--at', TUE, '--update', file(monday));
    expect(h.bases).toEqual(['', MON]);
    expect(images()).toEqual(['mail.latest.20261202T030000Z-bbbbbbbb.img']);
    expect(h.out).toContain('20261201T030000Z-aaaaaaaa');
    expect(h.out).toContain(TUE);
  });

  it('takes an image from before this naming, saying its snapshot is not known', async () => {
    writeFileSync(file('mail.latest.img'), image('old'));
    h.json = true;
    await download('--at', TUE, '--update', file('mail.latest.img'));
    expect(h.bases).toEqual(['old']);
    expect(JSON.parse(h.out).updatedFrom).toEqual({ image: file('mail.latest.img') });
  });

  it('gives the older image back when the fetch was refused before it changed anything', async () => {
    await download('--at', MON);
    h.end = 'refused';
    await expect(download('--at', TUE, '--update', file(monday))).rejects.toThrow(/refused/);
    expect(readdirSync(dir)).toEqual([monday]);
    expect(text(file(monday))).toBe(MON);
  });

  it('an interrupted update resumes with the same command', async () => {
    await download('--at', MON);
    h.end = 'killed';
    await expect(download('--at', TUE, '--update', file(monday))).rejects.toThrow(/partial/);
    h.end = 'ok';
    await download('--at', TUE, '--update', file(monday));
    expect(images().map((f) => text(file(f)))).toEqual([TUE]);
  });

  it('spends no older image when the snapshot is there already', async () => {
    for (const at of [MON, TUE]) await download('--at', at);
    await download('--at', TUE, '--update', file(monday));
    expect(images().map((f) => text(file(f)))).toEqual([MON, TUE]);
  });

  it.each([
    ['another repository', 'shop.latest.20261201T030000Z-aaaaaaaa.img', undefined],
    ['a machine download, which has a state file', 'mail.latest.img', 'mail.latest.state.json'],
    ['a file that is not there', monday, undefined],
  ])('refuses %s and fetches nothing', async (why, name, state) => {
    if (why !== 'a file that is not there') writeFileSync(file(name), image('old'));
    if (state) writeFileSync(file(state), '{}');
    await expect(download('--at', TUE, '--update', file(name))).rejects.toThrow(name);
    expect(h.bases).toEqual([]);
  });

  it('without a file takes the newest earlier image', async () => {
    for (const at of [MON, TUE]) await download('--at', at);
    await download('--at', WED, '--update');
    expect(h.bases.at(-1)).toBe(TUE);
    expect(images().map((f) => text(file(f)))).toEqual([MON, WED]);
  });

  it('without a file starts from nothing when there is no earlier image', async () => {
    await download('--at', MON, '--update');
    expect(h.bases).toEqual(['']);
  });
});
