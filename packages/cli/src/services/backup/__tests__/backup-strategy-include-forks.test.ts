/**
 * `--include-forks` over a real config file: the switch is in the file after a save, and the schedule reads it from
 * there. A key that the schema does not declare is dropped by the first load, so nothing here fakes the config.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import { applyBackupStrategyOptions } from '../../../commands/backup-strategy.js';
import { configService } from '../../config/config-resources.js';
import { expectedScheduleUnits } from '../backup-schedule.js';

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
