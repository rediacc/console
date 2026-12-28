import { describe, expect, it } from 'vitest';
import { type BackupDeleteFacts, BackupDeleteFactsSchema, backupFactsChange } from '../index.js';

const shown: BackupDeleteFacts = BackupDeleteFactsSchema.parse({
  app: 'app-1',
  machines: [],
  snapshots: { count: 3, oldest: '2026-12-01', newest: '2026-12-03' },
  bytes: 10,
  stores: [
    { id: 'home', hosted: true, bucket: null },
    { id: 'office', hosted: false, bucket: 'one' },
  ],
  apps: [],
  sharing: ['fork-1'],
  elsewhere: [],
  effect: { now: false, at: '2027-01-03T10:00:00.000Z', waitDays: 7 },
  mark: null,
  retention: null,
  window: null,
  cleanup: null,
});

describe('backupFactsChange', () => {
  it('takes more or fewer snapshots, fewer apps and stores, and a later clock as the same delete', () => {
    const snapshots = { count: 9, oldest: null, newest: '2026-12-09' };
    const effect = { ...shown.effect, at: '2027-01-03T10:02:00.000Z' };
    const now = { ...shown, snapshots, bytes: 99, effect, sharing: [], stores: [shown.stores[0]] };
    expect(backupFactsChange(shown, now)).toBeNull();
  });

  it('names what is another delete', () => {
    const early = { app: 'app-2', count: 1, oldest: null, newest: null };
    const bucket = [{ id: 'office', hosted: false, bucket: 'two' }];
    const fixed = { now: false, at: '2027-01-03T10:00:00.000Z', waitDays: null };
    const change = (now: Partial<BackupDeleteFacts>) =>
      backupFactsChange(shown, { ...shown, ...now });
    expect(change({ app: 'app-2' })).toBe('app');
    expect(change({ sharing: ['fork-1', 'fork-2'] })).toBe('app');
    expect(change({ elsewhere: [early] })).toBe('app');
    expect(change({ stores: bucket })).toBe('store');
    expect(change({ effect: fixed })).toBe('date');
    expect(change({ window: { before: 7, after: 1 } })).toBe('value');
  });
});
