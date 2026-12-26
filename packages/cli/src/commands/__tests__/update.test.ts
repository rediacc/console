import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_RELEASES_ORIGIN,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockOutputService = vi.hoisted(() => ({
  outputService: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('../../services/core/output.js', () => mockOutputService);

const mockCheckForUpdate = vi.hoisted(() => vi.fn());
const mockPerformUpdate = vi.hoisted(() => vi.fn());
vi.mock('../../services/update/updater.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/update/updater.js')>()),
  checkForUpdate: mockCheckForUpdate,
  performUpdate: mockPerformUpdate,
}));

const mockInstallMethod = vi.hoisted(() => vi.fn());
vi.mock('../../utils/platform.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/platform.js')>()),
  getInstallMethod: mockInstallMethod,
}));

// Point the config dir at a scratch XDG_CONFIG_HOME *before* importing update.js (config-file-storage captures getConfigDir() at module load). handleChannelSwitch now writes the active config file (rediacc.json), not the retired server.json.
const configHome = mkdtempSync(join(tmpdir(), 'rdc-update-home-'));
process.env.XDG_CONFIG_HOME = configHome;
const configDir = join(configHome, 'rediacc');
const configPath = join(configDir, 'rediacc.json');

const { handleChannelSwitch, registerUpdateCommand } = await import('../update.js');
const { configFileStorage } = await import('../../adapters/config-file-storage.js');

function readConfig(): Record<string, unknown> {
  return JSON.parse(readFileSync(configPath, 'utf-8'));
}

describe('handleChannelSwitch', () => {
  beforeEach(() => {
    mkdirSync(configDir, { recursive: true });
    rmSync(configPath, { force: true });
    rmSync(`${configPath}.bak`, { force: true });
    configFileStorage.clearCache();
    delete process.env.REDIACC_CONFIG;
    mockOutputService.outputService.success.mockReset();
    mockOutputService.outputService.error.mockReset();
  });

  afterEach(() => {
    rmSync(configPath, { force: true });
    rmSync(`${configPath}.bak`, { force: true });
  });

  afterAll(() => {
    rmSync(configHome, { recursive: true, force: true });
  });

  it('creates the default config with account.updateChannel when none exists', async () => {
    const result = await handleChannelSwitch('edge', {});

    expect(existsSync(configPath)).toBe(true);
    const parsed = readConfig();
    expect((parsed.account as Record<string, unknown>).updateChannel).toBe('edge');
    expect(parsed.schemaVersion).toBe(3);
    expect(result).toBe(true);
    expect(mockOutputService.outputService.success).toHaveBeenCalled();
  });

  it('merges updateChannel into an existing config without clobbering other account fields', async () => {
    writeFileSync(
      configPath,
      JSON.stringify({
        schemaVersion: 3,
        id: '00000000-0000-4000-8000-000000000001',
        version: 1,
        encryption: { mode: 'plaintext' },
        account: {
          accountServer: WK_ACCOUNT_DEFAULT_ORIGIN,
          e2ePublicKey: 'MEIwBQYDK2VwAzkA...',
          releasesUrl: WK_RELEASES_ORIGIN,
        },
      })
    );

    await handleChannelSwitch('stable', {});

    const account = readConfig().account as Record<string, unknown>;
    expect(account).toMatchObject({
      accountServer: WK_ACCOUNT_DEFAULT_ORIGIN,
      e2ePublicKey: 'MEIwBQYDK2VwAzkA...',
      releasesUrl: WK_RELEASES_ORIGIN,
      updateChannel: 'stable',
    });
  });

  it('overwrites an existing updateChannel in place', async () => {
    writeFileSync(
      configPath,
      JSON.stringify({
        schemaVersion: 3,
        id: '00000000-0000-4000-8000-000000000002',
        version: 1,
        encryption: { mode: 'plaintext' },
        account: { accountServer: WK_SITE_ORIGIN, updateChannel: 'edge' },
      })
    );

    await handleChannelSwitch('stable', {});

    const account = readConfig().account as Record<string, unknown>;
    expect(account.updateChannel).toBe('stable');
  });

  it('errors when a non-default named config does not exist', async () => {
    process.env.REDIACC_CONFIG = 'ghost';
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });

    await expect(handleChannelSwitch('edge', {})).rejects.toThrow('exit');
    expect(mockOutputService.outputService.error).toHaveBeenCalled();

    exitSpy.mockRestore();
  });

  it('returns false when called with --force (skip subsequent update)', async () => {
    const result = await handleChannelSwitch('edge', { force: true });
    expect(result).toBe(false);
  });

  it('returns false when called with --check-only', async () => {
    const result = await handleChannelSwitch('edge', { checkOnly: true });
    expect(result).toBe(false);
  });
});

describe('the update command in a closed country', () => {
  it.each([[['--check-only']], [[]]])('%j shows the reason and exits with 1', async (args) => {
    mockOutputService.outputService.error.mockReset();
    mockOutputService.outputService.success.mockReset();
    mockInstallMethod.mockReturnValue('npm');
    const updater = await import('../../services/update/updater.js');
    vi.spyOn(updater, 'checkForUpdate').mockResolvedValue({
      updateAvailable: false,
      currentVersion: '1.0.0',
      refusal: 'We cannot offer updates in your country.',
    });
    const { registerUpdateCommand } = await import('../update.js');
    const { Command } = await import('commander');
    const program = new Command();
    registerUpdateCommand(program);
    await program.parseAsync(['node', 'rdc', 'update', ...args]);
    expect(mockOutputService.outputService.error.mock.calls).toEqual([
      ['We cannot offer updates in your country.'],
    ]);
    expect(mockOutputService.outputService.success).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
  });
});

describe('rdc update with a refused release manifest', () => {
  const REFUSED = {
    updateAvailable: false,
    currentVersion: '0.4.42',
    refused: 'commands.update.errors.badSignature',
  };

  async function runUpdate(...args: string[]) {
    const program = new Command();
    registerUpdateCommand(program);
    await program.parseAsync(['node', 'rdc', 'update', ...args]);
  }

  beforeEach(() => {
    mockOutputService.outputService.success.mockReset();
    mockOutputService.outputService.error.mockReset();
    mockCheckForUpdate.mockReset().mockResolvedValue(REFUSED);
    mockPerformUpdate.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['sea', []],
    ['sea', ['--check-only']],
    ['npm', []],
    ['npm', ['--check-only']],
  ])('says so and fails for a %s install with %j', async (method, args) => {
    mockInstallMethod.mockReturnValue(method);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });

    await expect(runUpdate(...args)).rejects.toThrow('exit');

    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(mockOutputService.outputService.error.mock.calls[0][0]).toContain(
      'its signature is not valid'
    );
    expect(mockOutputService.outputService.success).not.toHaveBeenCalled();
    expect(mockPerformUpdate).not.toHaveBeenCalled();
  });
});
