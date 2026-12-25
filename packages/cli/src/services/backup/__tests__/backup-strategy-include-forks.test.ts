/**
 * `--include-forks` over a real config file: the switch is in the file after a save, and the schedule reads it from
 * there. A key that the schema does not declare is dropped by the first load, so nothing here fakes the config.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import { applyBackupStrategyOptions } from '../../../commands/backup-strategy.js';
import { configService } from '../../config/config-resources.js';
import { expectedScheduleUnits } from '../backup-schedule.js';
import { knownForks } from '../backup-schedule-targets.js';
import { splitOptional } from '../backup-store-pick.js';

const NAME = 'include-forks';
const FILE = join(getConfigDir(), `${NAME}.json`);
const MAIL = '22222222-2222-4222-8222-222222222222';
const TRIAL = '33333333-3333-4333-8333-333333333333';

const onDisk = () =>
  (JSON.parse(readFileSync(FILE, 'utf8')) as RdcConfig).resources?.backupStrategies?.daily;
const covered = async () => {
  configFileStorage.clearCache();
  configService.resetResourceView();
  return (await expectedScheduleUnits('web')).flatMap((unit) => unit.repoGuids ?? []);
};

beforeEach(() => {
  mkdirSync(getConfigDir(), { recursive: true });
  const config = {
    ...{ schemaVersion: 3, id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5c', version: 1 },
    encryption: { mode: 'plaintext' },
    resources: {
      machines: { web: { ip: '192.0.2.1', user: 'root', backupStrategies: ['daily'] } },
      repositories: {
        mail: {
          ...{ grand: 'latest', placement: { machine: 'web' } },
          tags: {
            latest: { repositoryGuid: MAIL },
            trial: { repositoryGuid: TRIAL, grandGuid: MAIL, parentGuid: MAIL },
          },
        },
      },
      backupStrategies: {
        daily: {
          schedule: '0 3 * * *',
          destinations: [{ kind: 'hosted-service', name: 'd' }],
        },
      },
    },
  };
  writeFileSync(FILE, JSON.stringify(config));
  configFileStorage.clearCache();
  configService.setRuntimeConfig(NAME);
  configService.resetResourceView();
});

afterAll(() => {
  rmSync(FILE, { force: true });
  configFileStorage.clearCache();
  configService.setRuntimeConfig(null);
  configService.resetResourceView();
});

describe('--include-forks', () => {
  it('is in the file after the save, and the schedule then covers the forks', async () => {
    expect(await covered()).toEqual([MAIL]);
    await applyBackupStrategyOptions('daily', { includeForks: true });
    expect(onDisk()).toMatchObject({ includeForks: true });
    expect(await covered()).toEqual([MAIL, TRIAL]);
  });

  it('outlives a later save of something else', async () => {
    await applyBackupStrategyOptions('daily', { includeForks: true });
    configFileStorage.clearCache();
    configService.resetResourceView();
    await applyBackupStrategyOptions('daily', { cron: '0 4 * * *' });
    expect(onDisk()).toMatchObject({ schedule: '0 4 * * *', includeForks: true });
  });

  it('--no-include-forks takes it out again', async () => {
    await applyBackupStrategyOptions('daily', { includeForks: true });
    await applyBackupStrategyOptions('daily', { includeForks: false });
    expect(onDisk()).not.toHaveProperty('includeForks');
    expect(await covered()).toEqual([MAIL]);
  });
});

/** Change the config file, then split its repositories the way `backup status` does. */
async function optionalAfter(change: (resources: NonNullable<RdcConfig['resources']>) => void) {
  const config = JSON.parse(readFileSync(FILE, 'utf8')) as RdcConfig;
  change(config.resources as NonNullable<RdcConfig['resources']>);
  writeFileSync(FILE, JSON.stringify(config));
  configFileStorage.clearCache();
  configService.resetResourceView();
  const units = await expectedScheduleUnits('web');
  const current = await configService.getCurrent();
  const forks = knownForks(current as RdcConfig);
  return { units, ...splitOptional(await configService.listRepositories(), units, forks) };
}

describe('what backup status calls optional', () => {
  const daily = (r: NonNullable<RdcConfig['resources']>) =>
    r.backupStrategies?.daily as { include?: string[]; exclude?: string[] };

  it('is a fork that no unit covers', async () => {
    expect((await optionalAfter(() => {})).optional).toEqual(['mail:trial']);
  });

  it('is never an original, also when its record looks like that of a fork', async () => {
    const { counted, optional } = await optionalAfter((resources) => {
      const record = resources.repositories?.mail.tags.latest;
      Object.assign(record ?? {}, { grandGuid: TRIAL, parentGuid: TRIAL });
      daily(resources).exclude = ['mail'];
    });
    expect(optional).toEqual(['mail:trial']);
    expect(counted.map((repo) => repo.config.repositoryGuid)).toEqual([MAIL]);
  });

  it('a strategy whose list names nothing on this machine covers nothing, so the original counts', async () => {
    const { units, counted, optional } = await optionalAfter((resources) => {
      const away = { grand: 'latest', placement: { machine: 'other' }, tags: {} };
      const tags = { latest: { repositoryGuid: '44444444-4444-4444-8444-444444444444' } };
      Object.assign(resources.repositories ?? {}, { shop: { ...away, tags } });
      daily(resources).include = ['shop'];
    });
    expect(units).toEqual([expect.objectContaining({ unitName: 'daily', repoGuids: [] })]);
    expect(optional).toEqual(['mail:trial']);
    expect(counted.map((repo) => repo.config.repositoryGuid)).toContain(MAIL);
  });

  it('a strategy that cannot be resolved covers nobody knows what, so nothing is optional', async () => {
    const { units, optional } = await optionalAfter((resources) => {
      daily(resources).include = ['ghost'];
    });
    expect(units[0]).not.toHaveProperty('repoGuids');
    expect(optional).toEqual([]);
  });
});
