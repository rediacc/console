/**
 * Deleting a slot secret (worklist #9ff2a369): a split slot takes the PRF half and the step key kept beside it along,
 * an unsplit slot is deleted alone, as before.
 */
import { randomBytes, toBase64 } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { deleteSlotSecret, deviceHalfSlotValue } from '../device-half-store.js';

const KEY_ID = 'rdc:pk:delete-1';

function memStorage(entries: Record<string, string>) {
  const mem = new Map(Object.entries(entries));
  const deleted: string[] = [];
  return {
    mem,
    deleted,
    storage: {
      get: async (k: string) => mem.get(k) ?? null,
      set: async (k: string, v: string) => void mem.set(k, v),
      delete: (k: string) => {
        deleted.push(k);
        mem.delete(k);
        return Promise.resolve();
      },
      type: 'mem',
    },
  };
}

describe('deleteSlotSecret', () => {
  it('a split slot goes with its PRF half and step key', async () => {
    const s = memStorage({
      [KEY_ID]: deviceHalfSlotValue(toBase64(randomBytes(32))),
      [`rdc:prf-half:${KEY_ID}`]: 'held',
      [`rdc:step-key:${KEY_ID}`]: 'cached',
      'rdc:prf-half:other': 'kept',
    });
    await deleteSlotSecret(KEY_ID, s.storage);
    expect([...s.mem.keys()]).toEqual(['rdc:prf-half:other']);
  });

  it('an unsplit slot is deleted alone (control)', async () => {
    const s = memStorage({ [KEY_ID]: toBase64(randomBytes(64)) });
    await deleteSlotSecret(KEY_ID, s.storage);
    expect(s.deleted).toEqual([KEY_ID]);
    expect(s.mem.size).toBe(0);
  });
});
