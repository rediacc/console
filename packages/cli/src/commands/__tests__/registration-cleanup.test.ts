import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ removed: [] as string[] }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: () => Promise.resolve({ repositoryGuid: 'guid-1' }),
    removeRepository: (key: string) => Promise.resolve(void m.removed.push(key)),
  },
}));

import { JobOverlapRefusedError } from '../../services/executor/job-refusals.js';
import { JobDispatchedError } from '../../services/jobs/command-job.js';
import { startOrDrop } from '../registration-cleanup.js';

const entry = { name: 'shop-new', guid: 'guid-1' };
beforeEach(() => void (m.removed = []));

it('a restore whose start was refused leaves no entry, so the same command can be run again', async () => {
  const refused = new JobOverlapRefusedError([], { machineName: 'm1' });
  await expect(startOrDrop(entry, () => Promise.reject(refused))).rejects.toBe(refused);
  expect(m.removed).toEqual(['shop-new:latest']);
});

it('control: a job that was started keeps the entry with the disk key', async () => {
  const lost = new JobDispatchedError('r', 'j', new Error('store'));
  await expect(startOrDrop(entry, () => Promise.reject(lost))).rejects.toBe(lost);
  expect(m.removed).toEqual([]);
});
