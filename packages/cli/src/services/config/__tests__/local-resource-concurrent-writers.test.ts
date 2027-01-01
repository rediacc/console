/**
 * Two writers of one config file must not lose each other's records. A LocalResourceState is the view a command loads once at start; a long command persisted that whole view late, so a record a shorter command stored in the meantime was written away.
 *
 * Live, 2026-10-15: `repo create rca74-a` exited 0 with its entry in dev.json, and the entry was gone a minute later while a second command used the same config. Real files under the test's config home; every writer goes through the storage lock.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import { beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import type { ArchivedRepository, RdcConfig, RepositoryConfig } from '../../../types/index.js';
import { LocalResourceState } from '../resource-state.js';

const NAME = 'concurrent-writers';

function configPath(): string {
  return join(getConfigDir(), `${NAME}.json`);
}

function onDisk(): RdcConfig {
  return JSON.parse(readFileSync(configPath(), 'utf8')) as RdcConfig;
}

function repo(n: number): RepositoryConfig {
  return {
    repositoryGuid: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    credential: `credential-${n}`,
  } as RepositoryConfig;
}

function archived(n: number): ArchivedRepository {
  return {
    ...repo(n),
    name: `gone-${n}`,
    tag: 'latest',
    deletedAt: '2026-10-01T00:00:00.000Z',
  } as ArchivedRepository;
}

/** A writer as a command runs one: load the view once, edit it later, persist. */
async function openView(): Promise<LocalResourceState> {
  configFileStorage.clearCache();
  return LocalResourceState.load(await configFileStorage.loadDecrypted(NAME), NAME);
}

beforeEach(() => {
  mkdirSync(getConfigDir(), { recursive: true });
  writeFileSync(
    configPath(),
    JSON.stringify({
      schemaVersion: 3,
      id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
      version: 1,
      encryption: { mode: 'plaintext' },
      resources: {
        machines: { m1: { ip: '192.0.2.1', user: 'root' } },
        repositories: { seed: { grand: 'latest', tags: { latest: repo(0) } } },
      },
    })
  );
  configFileStorage.clearCache();
});

describe('concurrent writers of one config keep every record', () => {
  it('a record stored after a view was loaded survives that view persisting', async () => {
    const long = await openView();
    const quick = await openView();

    const quickRepos = quick.getRepositories();
    quickRepos['rca74-a'] = repo(1);
    await quick.setRepositories(quickRepos);

    const longRepos = long.getRepositories();
    longRepos.other = repo(2);
    await long.setRepositories(longRepos);

    expect(
      Object.keys(onDisk().resources?.repositories ?? {}).sort(
        (a, b) => Number(a > b) - Number(a < b)
      )
    ).toEqual(['other', 'rca74-a', 'seed']);
  });

  it('a removal and an addition by two stale views both land, and other buckets are untouched', async () => {
    const remover = await openView();
    const adder = await openView();

    const machines = adder.getMachines();
    machines.m2 = { ip: '192.0.2.2', user: 'root' };
    await adder.setMachines(machines);

    const repos = remover.getRepositories();
    delete repos['seed:latest'];
    await remover.setRepositories(repos);

    const doc = onDisk();
    expect(doc.resources?.repositories).toBeUndefined();
    expect(
      Object.keys(doc.resources?.machines ?? {}).sort((a, b) => Number(a > b) - Number(a < b))
    ).toEqual(['m1', 'm2']);
  });

  it('a removal by a stale view takes only the repository it read, never one made anew or copied since', async () => {
    const remover = await openView();
    const noter = await openView();
    const other = await openView();
    await other.setRepositories({});
    await other.setRepositories({ 'seed:latest': repo(9), 'seed:copy': repo(8) });

    await remover.setRepositories({});
    expect(onDisk().resources?.repositories?.seed.tags).toEqual({ latest: repo(9), copy: repo(8) });

    const repos = noter.getRepositories();
    repos['seed:latest'] = { ...repos['seed:latest'], secrets: { A: { value: 'x', mode: 'env' } } };
    await expect(noter.setRepositories(repos)).rejects.toThrow(/"seed:latest".*secrets/s);
    expect(onDisk().state?.repos).toBeUndefined();
    // The refused note is gone from the view: its next write brings nothing back.
    await noter.setMachines({ ...noter.getMachines(), m2: { ip: '192.0.2.2', user: 'root' } });
    expect(onDisk().resources?.repositories?.seed.tags.latest).toEqual(repo(9));
  });

  it('two stale views leave no app under two names, no key without a holder and no record of another key', async () => {
    const expired = { ...archived(5), deletedAt: '2020-01-01T00:00:00.000Z' };
    const first = await openView();
    await first.setRepositoriesAndArchive(
      { ...first.getRepositories(), 'live:latest': { ...repo(6), credential: 'credential-5' } },
      [expired, archived(7)]
    );
    const [renamer, expirer, purger, other] = [
      ...[await openView(), await openView(), await openView(), await openView()],
    ];
    const { 'seed:latest': seed } = other.getRepositories();
    await other.setRepositoriesAndArchive({ 'a:latest': seed }, [
      expired,
      { ...archived(7), credential: 'credential-new' },
    ]);

    const { 'seed:latest': old, ...rest } = renamer.getRepositories();
    await expect(renamer.setRepositories({ ...rest, 'b:latest': old })).rejects.toThrow(
      '"b:latest"'
    );
    // The record went by age since `live` holds its key too, and `live` is gone.
    await expect(expirer.setDeletedRepositories([archived(7)])).rejects.toThrow('"gone-5:latest"');
    await expect(purger.setDeletedRepositories([expired])).rejects.toThrow('"gone-7:latest"');
    const doc = onDisk();
    expect(Object.keys(doc.resources?.repositories ?? {})).toEqual(['a']);
    expect(doc.resources?.deletedRepositories?.map((record) => record.credential)).toEqual([
      ...['credential-5', 'credential-new'],
    ]);
  });

  it('twenty concurrent writers, each loaded before any persisted, lose nothing', async () => {
    const views = await Promise.all(Array.from({ length: 20 }, () => openView()));

    await Promise.all(
      views.map((view, i) => {
        const repos = view.getRepositories();
        repos[`r${i}`] = repo(100 + i);
        return view.setRepositories(repos);
      })
    );

    const names = Object.keys(onDisk().resources?.repositories ?? {});
    expect(names).toHaveLength(21);
    for (let i = 0; i < 20; i++) expect(names).toContain(`r${i}`);
  });

  it('a view keeps writing correctly after its own persist rebased it', async () => {
    const view = await openView();
    const other = await openView();

    const otherRepos = other.getRepositories();
    otherRepos.theirs = repo(3);
    await other.setRepositories(otherRepos);

    const first = view.getRepositories();
    first.mine = repo(4);
    await view.setRepositories(first);
    const second = view.getRepositories();
    delete second['mine:latest'];
    await view.setRepositories(second);

    expect(
      Object.keys(onDisk().resources?.repositories ?? {}).sort(
        (a, b) => Number(a > b) - Number(a < b)
      )
    ).toEqual(['seed', 'theirs']);
  });

  it('archive records appended by two stale views both land', async () => {
    const first = await openView();
    const second = await openView();

    await first.setDeletedRepositories([...first.getDeletedRepositories(), archived(5)]);
    await second.setDeletedRepositories([...second.getDeletedRepositories(), archived(6)]);

    expect(
      (onDisk().resources?.deletedRepositories ?? [])
        .map((r) => r.repositoryGuid)
        .sort((a, b) => Number(a > b) - Number(a < b))
    ).toEqual([archived(5).repositoryGuid, archived(6).repositoryGuid]);
  });

  it('an archive purged by one stale view keeps the record another view appended', async () => {
    const seeded = await openView();
    await seeded.setDeletedRepositories([archived(7)]);

    const purger = await openView();
    const appender = await openView();
    await appender.setDeletedRepositories([...appender.getDeletedRepositories(), archived(8)]);
    await purger.setDeletedRepositories([]);

    expect((onDisk().resources?.deletedRepositories ?? []).map((r) => r.repositoryGuid)).toEqual([
      archived(8).repositoryGuid,
    ]);
  });

  it('the ssh pair another view stored survives a view that never touched it', async () => {
    const writer = await openView();
    const bystander = await openView();

    await writer.setSSH({ privateKey: 'priv', publicKey: 'pub', knownHosts: 'hosts' });
    const machines = bystander.getMachines();
    machines.m2 = { ip: '192.0.2.2', user: 'root' };
    await bystander.setMachines(machines);

    expect(onDisk().credentials?.ssh).toEqual({
      privateKey: 'priv',
      publicKey: 'pub',
      knownHosts: 'hosts',
    });
  });

  it('two views that both set the ssh pair leave the later whole pair, never a mix', async () => {
    const first = await openView();
    const second = await openView();

    await first.setSSH({ privateKey: 'priv-1', publicKey: 'pub-1', knownHosts: 'hosts-1' });
    await second.setSSH({ privateKey: 'priv-2', publicKey: 'pub-2', knownHosts: 'hosts-2' });

    expect(onDisk().credentials?.ssh).toEqual({
      privateKey: 'priv-2',
      publicKey: 'pub-2',
      knownHosts: 'hosts-2',
    });
  });
});
