/**
 * `rdc backup download` from a machine keeps one image per snapshot. Every run used to update `<name>.<tag>.img` in
 * place, so last week's copy was gone as soon as this week's run began, and gone for good when that run failed.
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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireLocalLock, readImageState } from '../../services/backup-image/state.js';
import { type DownloadDeps, runDownload } from '../../services/backup-image/transfer.js';

const MON = '2026-12-01T03:00:00Z';
const TUE = '2026-12-02T03:00:00Z';
const WED = '2026-12-03T03:00:00Z';

let to: string;
/** What each transfer found in its destination, '' for a fresh one. */
let bases: string[];
/** How the next transfer ends. */
let rsyncExit: number;
let openFails: boolean;

function deps(takenAt: string, guid = 'g-1'): DownloadDeps {
  return {
    assertRsyncCapable: () => Promise.resolve(),
    resolveTargets: () =>
      Promise.resolve([
        { repo: 'mail', tag: 'latest', machine: 'm1', guid, grandGuid: null, datastore: '/ds' },
      ]),
    openSession: () =>
      openFails
        ? Promise.reject(new Error('machine is down'))
        : Promise.resolve({
            ready: {
              snapshot: '/ds/.snapshot-x',
              guid,
              takenAt,
              apparentBytes: 1024,
              allocatedBytes: 512,
              rsyncPath: '/usr/bin/rsync',
              lowPriority: [],
            },
            ping: () => Promise.resolve(true),
            sha256: () => Promise.resolve('aa'),
            quit: () => Promise.resolve(),
          } as never),
    runRsync: (req) => {
      bases.push(existsSync(req.dest) ? readFileSync(req.dest, 'utf8') : '');
      writeFileSync(req.dest, rsyncExit === 0 ? takenAt : `half of ${takenAt}`);
      return Promise.resolve({ exitCode: rsyncExit, literalBytes: 1, matchedBytes: 1 });
    },
    hashFile: () => Promise.resolve('aa'),
    sleep: () => Promise.resolve(),
    now: () => new Date(takenAt),
    write: () => undefined,
  };
}

async function run(takenAt: string, update?: true | string, guid?: string) {
  const { results } = await runDownload(
    { to, refs: ['mail'], config: 'c', skipSpaceCheck: true, update },
    deps(takenAt, guid)
  );
  return results[0];
}

const at = (name: string) => join(to, 'm1', name);
const files = (end: string) =>
  readdirSync(join(to, 'm1'))
    .filter((f) => f.endsWith(end))
    .sort();
const contents = () => files('.img').map((f) => readFileSync(at(f), 'utf8'));

beforeEach(() => {
  to = mkdtempSync(join(tmpdir(), 'machine-files-'));
  bases = [];
  rsyncExit = 0;
  openFails = false;
});
afterEach(() => rmSync(to, { recursive: true, force: true }));

describe('backup download from a machine, one image per snapshot', () => {
  it('keeps the earlier copies, each with its own state file', async () => {
    for (const day of [MON, TUE, WED]) await run(day);
    expect(contents()).toEqual([MON, TUE, WED]);
    expect(files('.state.json')).toHaveLength(3);
    expect(files('.img')[0]).toBe('mail.latest.20261201T030000Z.img');
    expect(readImageState(at('mail.latest.20261201T030000Z.state.json'))?.status).toBe('complete');
  });

  it('a failed run leaves the earlier copy complete', async () => {
    await run(MON);
    rsyncExit = 1;
    expect((await run(TUE)).status).toBe('incomplete');
    expect(readFileSync(at('mail.latest.20261201T030000Z.img'), 'utf8')).toBe(MON);
  });

  it('continues an interrupted copy with the next snapshot and leaves no second file', async () => {
    rsyncExit = 1;
    await run(MON);
    rsyncExit = 0;
    const result = await run(TUE);
    expect(result).toMatchObject({ resumed: true, status: 'complete' });
    expect(result.updatedFrom).toBeUndefined();
    expect(bases).toEqual(['', `half of ${MON}`]);
    expect(contents()).toEqual([TUE]);
    expect(files('.state.json')).toHaveLength(1);
  });

  it('does not continue the interrupted copy of another repository of the same name', async () => {
    rsyncExit = 1;
    await run(MON, undefined, 'g-old');
    rsyncExit = 0;
    await run(TUE);
    expect(bases).toEqual(['', '']);
    expect(files('.img')).toHaveLength(2);
  });
});

describe('backup download from a machine with --update', () => {
  it('uses up the newest complete copy and names both snapshots', async () => {
    for (const day of [MON, TUE]) await run(day);
    const result = await run(WED, true);
    expect(bases.at(-1)).toBe(TUE);
    expect(contents()).toEqual([MON, WED]);
    expect(files('.state.json')).toHaveLength(2);
    expect(result.updatedFrom).toEqual({
      image: at('mail.latest.20261202T030000Z.img'),
      snapshot: TUE,
    });
  });

  it('uses up the copy named', async () => {
    for (const day of [MON, TUE]) await run(day);
    await run(WED, at('mail.latest.20261201T030000Z.img'));
    expect(bases.at(-1)).toBe(MON);
    expect(contents()).toEqual([TUE, WED]);
  });

  it('takes a copy from before the names had a time', async () => {
    await run(MON);
    for (const end of ['img', 'state.json']) {
      renameSync(at(`mail.latest.20261201T030000Z.${end}`), at(`mail.latest.${end}`));
    }
    await run(TUE, true);
    expect(bases.at(-1)).toBe(MON);
    expect(files('.img')).toEqual(['mail.latest.20261202T030000Z.img']);
  });

  it('starts from nothing when there is no earlier copy', async () => {
    expect((await run(MON, true)).status).toBe('complete');
    expect(bases).toEqual(['']);
  });

  it('leaves the older copy where it is when the machine does not answer', async () => {
    await run(MON);
    openFails = true;
    expect((await run(TUE, true)).status).toBe('failed');
    expect(contents()).toEqual([MON]);
    expect(readImageState(at('mail.latest.20261201T030000Z.state.json'))?.status).toBe('complete');
  });

  it('does not pull a copy away from an upload that reads it', async () => {
    await run(MON);
    acquireLocalLock(at('mail.latest.20261201T030000Z.lock'));
    expect((await run(TUE, true)).status).not.toBe('complete');
    expect(readFileSync(at('mail.latest.20261201T030000Z.img'), 'utf8')).toBe(MON);
    expect(readImageState(at('mail.latest.20261201T030000Z.state.json'))?.status).toBe('complete');
  });

  it('refuses a file that is no copy of this repository', async () => {
    await run(MON);
    writeFileSync(at('shop.latest.20261201T030000Z.img'), 'x');
    const result = await run(TUE, at('shop.latest.20261201T030000Z.img'));
    expect(result.status).toBe('failed');
    expect(result.error).toContain('shop.latest');
    expect(bases).toHaveLength(1);
  });
});
