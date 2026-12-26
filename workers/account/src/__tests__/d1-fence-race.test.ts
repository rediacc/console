import { describe, expect, it } from 'vitest';
import { D1Fence } from '../d1-fence.js';

/**
 * Concurrent stale-cache requests each run their own probe (a D1 promise belongs to the request that
 * started it). An older probe that resolves after a newer one must answer its own caller and leave the
 * newer answer in the cache (review 6b314ee6.1).
 */

function slowDb() {
  const pending: Array<(rows: unknown[]) => void> = [];
  const db = {
    prepare: () => ({
      all: () =>
        new Promise<{ results: unknown[] }>((resolve) => {
          pending.push((results) => resolve({ results }));
        }),
    }),
  } as unknown as D1Database;
  return { db, pending };
}

describe('D1Fence overlapping probes', () => {
  it('keeps the newer answer when an older probe resolves last', async () => {
    let clock = 0;
    const fence = new D1Fence(100, () => clock);
    const { db, pending } = slowDb();

    const older = fence.frozen(db);
    clock = 1;
    const newer = fence.frozen(db);
    expect(pending).toHaveLength(2);

    pending[1]?.([{ present: 1 }]); // the newer probe sees the fence up
    expect(await newer).toBe(true);
    pending[0]?.([]); // the older probe, started before the fence rose, lands last
    expect(await older).toBe(false);

    clock = 2;
    expect(await fence.frozen(db)).toBe(true);
    expect(pending).toHaveLength(2); // served from the cache, no third probe
  });

  it('keeps the newer answer when two probes started in the same millisecond and the older lands last', async () => {
    const fence = new D1Fence(100, () => 0);
    const { db, pending } = slowDb();

    const older = fence.frozen(db);
    const newer = fence.frozen(db);
    expect(pending).toHaveLength(2);

    pending[1]?.([{ present: 1 }]);
    expect(await newer).toBe(true);
    pending[0]?.([]);
    expect(await older).toBe(false);

    expect(await fence.frozen(db)).toBe(true);
    expect(pending).toHaveLength(2);
  });

  it('CONTROL: probes that resolve in order still refresh the cache', async () => {
    let clock = 0;
    const fence = new D1Fence(100, () => clock);
    const { db, pending } = slowDb();

    const first = fence.frozen(db);
    pending[0]?.([]);
    expect(await first).toBe(false);

    clock = 200; // past the TTL
    const second = fence.frozen(db);
    pending[1]?.([{ present: 1 }]);
    expect(await second).toBe(true);

    clock = 201;
    expect(await fence.frozen(db)).toBe(true);
  });
});
