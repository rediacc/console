import { describe, expect, it } from 'vitest';
import { getCommand } from '../../cli-contract/index.js';
import { backupDeleteStep, isBackupDeletePath } from '../backup-delete.js';
import { plainValueSlots, statedDigestMatches, summaryCommandLine } from '../request.js';

const slots = { subscription: 'sub-1', lineage: 'lin-1', snapshot: 'snap-1' };
const PATH = 'account backup snapshot delete';

describe('the step of a delete of hosted backups', () => {
  it('shows every field to the person and is fit for the wire', async () => {
    const { step, stepDigest } = await backupDeleteStep(PATH, slots);
    expect(plainValueSlots(step)).toEqual([]);
    expect(await statedDigestMatches(step, stepDigest)).toBe(true);
    expect(summaryCommandLine(undefined, step)).toBe(
      'rdc account backup snapshot delete --subscription sub-1 --lineage lin-1 --snapshot snap-1'
    );
  });

  it('has another digest for every field and every path', async () => {
    const digests = await Promise.all([
      backupDeleteStep(PATH, slots),
      backupDeleteStep(PATH, { ...slots, subscription: 'sub-2' }),
      backupDeleteStep(PATH, { ...slots, lineage: 'lin-2' }),
      backupDeleteStep(PATH, { ...slots, snapshot: 'snap-2' }),
      backupDeleteStep('account backup purge', slots),
      backupDeleteStep('account backup retention clear', { ...slots, stream: null }),
    ]);
    expect(new Set(digests.map((d) => d.stepDigest)).size).toBe(digests.length);
  });

  it('is no command of the contract, so the tap of a command never stands in for it', () => {
    expect(isBackupDeletePath(PATH)).toBe(true);
    expect(isBackupDeletePath('backup purge')).toBe(false);
    expect(getCommand(PATH)).toBeUndefined();
  });

  it('refuses a plain value in a slot it does not have', async () => {
    const { step } = await backupDeleteStep(PATH, slots);
    const stray = { ...step, params: { ...step.params, extra: step.params?.lineage } };
    expect(plainValueSlots(stray)).toEqual([{ where: 'params', key: 'extra' }]);
  });
});
