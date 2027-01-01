/** The lists of what rdc has left on machines: written like every other part of the config, and gone when they are empty. */
import { type RdcConfig, RdcConfigSchema } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const h = vi.hoisted(() => ({ config: {} as object }));
vi.mock('../synced-write.js', () => ({
  updateSyncedConfig: (_name: string, edit: (config: object) => object) => {
    h.config = edit(h.config);
    return Promise.resolve();
  },
}));

import { editLeftCopies } from '../left-copies.js';

const BASE = { schemaVersion: 3, id: '00000000-0000-4000-8000-000000000001', version: 1 } as const;
const NOTE = { machine: 'm1', since: '2026-12-31T00:00:00.000Z' };

describe('the lists of left copies', () => {
  beforeEach(() => {
    h.config = { ...BASE };
  });

  it('come with their first entry and go with the last one', async () => {
    await editLeftCopies('main', 'temporaryForks', (list) => ({ ...list, a: NOTE }));
    expect(h.config).toEqual({ ...BASE, leftCopies: { temporaryForks: { a: NOTE } } });
    await editLeftCopies('main', 'temporaryForks', () => ({}));
    expect(h.config).toEqual(BASE);
  });

  it('leave a list alone that this version does not know', async () => {
    h.config = { ...BASE, leftCopies: { later: { x: 1 }, temporaryForks: { a: NOTE } } };
    await editLeftCopies('main', 'temporaryForks', () => ({}));
    expect(h.config).toEqual({ ...BASE, leftCopies: { later: { x: 1 } } });
    expect(RdcConfigSchema.parse(h.config)).toEqual(h.config);
  });

  it('are kept by a schema that does not know them, which drops an unknown key of the state', () => {
    const older = z.object(RdcConfigSchema.shape).omit({ leftCopies: true }).loose();
    const left: RdcConfig['leftCopies'] = { temporaryForks: { a: NOTE } };
    const read = older.parse({ ...BASE, leftCopies: left, state: { later: left } });
    expect(read).toEqual({ ...BASE, leftCopies: left, state: {} });
  });
});
