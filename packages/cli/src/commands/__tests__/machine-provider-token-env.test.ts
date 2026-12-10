import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
const addCloudProvider = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { addCloudProvider, removeCloudProvider: vi.fn(), listCloudProviders: vi.fn() },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: vi.fn(), print: vi.fn(), format: vi.fn() },
}));
vi.mock('../../utils/errors.js', () => ({
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED, maskParams } from '@rediacc/shared/cli-contract/mask';
import { registerProviderCommands } from '../machine/provider.js';

async function add(args: string[]) {
  const program = new Command();
  program.exitOverride();
  registerProviderCommands(program);
  program.commands.forEach((c) => {
    c.exitOverride();
    c.commands.forEach((cc) => cc.exitOverride());
  });
  await program.parseAsync(['provider', 'add', ...args], { from: 'user' });
}

describe('provider add --token-env', () => {
  beforeEach(() => addCloudProvider.mockReset());
  afterEach(() => {
    delete process.env.TEST_PROVIDER_TOKEN;
  });

  it('stores the token read from the named environment variable', async () => {
    process.env.TEST_PROVIDER_TOKEN = 'tok-123';
    await add(['p1', '--provider', 'linode/linode', '--token-env', 'TEST_PROVIDER_TOKEN']);
    expect(addCloudProvider).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ apiToken: 'tok-123', provider: 'linode/linode' })
    );
  });

  it('refuses an unset or empty variable and stores nothing', async () => {
    await expect(
      add(['p1', '--provider', 'linode/linode', '--token-env', 'TEST_PROVIDER_TOKEN'])
    ).rejects.toThrow('commands.provider.add.tokenEnvEmpty');
    process.env.TEST_PROVIDER_TOKEN = '   ';
    await expect(
      add(['p1', '--provider', 'linode/linode', '--token-env', 'TEST_PROVIDER_TOKEN'])
    ).rejects.toThrow('commands.provider.add.tokenEnvEmpty');
    expect(addCloudProvider).not.toHaveBeenCalled();
  });

  it('stores the token passed as --token', async () => {
    await add(['p1', '--provider', 'linode/linode', '--token', ' tok-123 ']);
    expect(addCloudProvider).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ apiToken: 'tok-123' })
    );
  });

  it('refuses --token with --token-env, an empty --token, and neither', async () => {
    process.env.TEST_PROVIDER_TOKEN = 'tok-env';
    await expect(
      add(['p1', '--provider', 'a/b', '--token', 'x', '--token-env', 'TEST_PROVIDER_TOKEN'])
    ).rejects.toThrow('commands.provider.add.tokenConflict');
    await expect(add(['p1', '--provider', 'a/b', '--token', '  '])).rejects.toThrow(
      'commands.provider.add.tokenEmpty'
    );
    await expect(add(['p1', '--provider', 'a/b'])).rejects.toThrow(
      'commands.provider.add.tokenRequired'
    );
    expect(addCloudProvider).not.toHaveBeenCalled();
  });

  it('masks --token in the recorded command line, and leaves --token-env visible', () => {
    const entry = getCommand('provider add');
    const masked = maskParams(entry, { token: 'tok-secret', 'token-env': 'MY_VAR', provider: 'a/b' });
    expect(masked).toEqual({ token: MASKED, 'token-env': 'MY_VAR', provider: 'a/b' });
  });
});
