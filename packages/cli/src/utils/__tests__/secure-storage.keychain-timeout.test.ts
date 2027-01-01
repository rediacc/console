/**
 * The macOS Keychain at its time limit. `security` waits for a window that nobody answers when the Keychain is locked or
 * when the home folder has none, so each call has a limit, and a call that hit it says nothing about the item.
 * `security` is a stand-in behind a mocked execFileSync, platform mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stand = vi.hoisted(() => ({
  /** The `security` verbs that hang. */
  hang: [] as string[],
  calls: [] as { verb: string; timeout?: number }[],
  items: new Map<string, string>(),
}));

/** What `security` does with one item: store, print, or remove it; exit 44 for one that is not there. */
const security = vi.hoisted(() => (verb: string, words: string[]): string => {
  const after = (flag: string): string => words[words.indexOf(flag) + 1];
  const item = `${after('-a')} ${after('-s')}`;
  if (verb === 'add-generic-password') {
    stand.items.set(item, after('-w'));
    return '';
  }
  const stored = stand.items.get(item);
  if (stored === undefined) throw Object.assign(new Error('exit 44'), { status: 44 });
  if (verb === 'delete-generic-password') stand.items.delete(item);
  return `${stored}\n`;
});

vi.mock('node:child_process', () => ({
  execFileSync: (_tool: string, args: string[], options: { input?: string; timeout?: number }) => {
    const words = args[0] === '-i' ? (options.input ?? '').trim().split(' ') : args;
    stand.calls.push({ verb: words[0], timeout: options.timeout });
    if (stand.hang.includes(words[0])) {
      throw Object.assign(new Error('spawnSync security ETIMEDOUT'), { code: 'ETIMEDOUT' });
    }
    return security(words[0], words);
  },
}));

/** A fresh module per test: a native backend that passed its proof is remembered for the process. */
function fresh(): Promise<typeof import('../secure-storage.js')> {
  vi.resetModules();
  return import('../secure-storage.js');
}

describe('the Keychain at its time limit', () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  beforeEach(() => {
    stand.hang = [];
    stand.calls.length = 0;
    stand.items.clear();
    vi.stubEnv('REDIACC_SECRET_STORE', '');
    Object.defineProperty(process, 'platform', { value: 'darwin' });
  });
  afterEach(() => {
    if (platform) Object.defineProperty(process, 'platform', platform);
    vi.unstubAllEnvs();
  });

  it('gives every call a limit in which a person can type a password', async () => {
    const { KEYCHAIN_TIMEOUT_MS, getSecureStorage } = await fresh();
    const storage = getSecureStorage();
    await storage.set('k', 'secret');
    expect(await storage.get('k')).toBe('secret');
    await storage.delete('k');
    expect(new Set(stand.calls.map(({ verb }) => verb)).size).toBe(3);
    expect(stand.calls.every(({ timeout }) => timeout === KEYCHAIN_TIMEOUT_MS)).toBe(true);
    expect(KEYCHAIN_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
  });

  it('refuses a Keychain that does not answer, after two calls at most', async () => {
    stand.hang = ['find-generic-password', 'add-generic-password', 'delete-generic-password'];
    const { SecureStorageUnavailableError, getSecureStorage } = await fresh();
    let error: unknown;
    try {
      getSecureStorage();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SecureStorageUnavailableError);
    expect((error as InstanceType<typeof SecureStorageUnavailableError>).details?.[0]).toContain(
      'no answer within 60 seconds'
    );
    expect(stand.calls.length).toBeLessThanOrEqual(2);
  });

  it('does not take a secret for absent when the Keychain gets locked later', async () => {
    const { getSecureStorage } = await fresh();
    const storage = getSecureStorage();
    await storage.set('k', 'secret');
    stand.hang = ['find-generic-password'];
    await expect(storage.get('k')).rejects.toThrow('no answer within 60 seconds');
    // Control: an item that is not there is absent.
    stand.hang = [];
    expect(await storage.get('other')).toBeNull();
  });
});
