/**
 * The migration's master-password callback asks once per run (review 8b782117.1): the unchecked resolver does not
 * record its answer, so each blob decrypt in one migration used to prompt again.
 */
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';

const resolveUnchecked = vi.hoisted(() => vi.fn(() => Promise.resolve('throwaway-password')));

vi.mock('../../services/core/master-password.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/core/master-password.js')>()),
  resolveUncheckedMasterPassword: resolveUnchecked,
}));

const { ConfigFileStorage } = await import('../config-file-storage.js');

describe('migrationContext.getMasterPassword', () => {
  const context = () =>
    (
      new ConfigFileStorage(tmpdir()) as unknown as {
        migrationContext: () => { getMasterPassword: () => Promise<string> };
      }
    ).migrationContext();

  it('resolves the password once for several decrypts in one run', async () => {
    const ctx = context();
    expect(await ctx.getMasterPassword()).toBe('throwaway-password');
    expect(await ctx.getMasterPassword()).toBe('throwaway-password');
    expect(resolveUnchecked).toHaveBeenCalledTimes(1);
  });

  it('asks again in a new run, and again after a rejected prompt', async () => {
    resolveUnchecked.mockClear();
    await context().getMasterPassword();
    expect(resolveUnchecked).toHaveBeenCalledTimes(1);

    resolveUnchecked.mockClear();
    resolveUnchecked.mockRejectedValueOnce(new Error('cancelled'));
    const ctx = context();
    await expect(ctx.getMasterPassword()).rejects.toThrow('cancelled');
    await new Promise((r) => setImmediate(r));
    expect(await ctx.getMasterPassword()).toBe('throwaway-password');
    expect(resolveUnchecked).toHaveBeenCalledTimes(2);
  });
});
