import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These cases are a person's; what an agent is refused is in agent-config-commands.test.ts.
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
  assertAgentMachineAccess: async () => undefined,
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
const addCloudProvider = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { addCloudProvider, removeCloudProvider: vi.fn(), listCloudProviders: vi.fn() },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: vi.fn(), print: vi.fn(), format: vi.fn() },
}));
const askPassword = vi.hoisted(() => vi.fn());
vi.mock('../../utils/prompt.js', () => ({ askPassword }));
vi.mock('../../utils/errors.js', () => ({
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { getCommand } from '@rediacc/shared/cli-contract';
import { maskParams } from '@rediacc/shared/cli-contract/mask';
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

const ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
const setTty = (value: boolean | undefined) =>
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });

describe('provider add token intake', () => {
  beforeEach(() => {
    addCloudProvider.mockReset();
    askPassword.mockReset();
    setTty(false);
  });
  afterEach(() => {
    delete process.env.TEST_PROVIDER_TOKEN;
    if (ttyDescriptor) Object.defineProperty(process.stdin, 'isTTY', ttyDescriptor);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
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

  it('declares --token-env and no argv token option', () => {
    const provider = new Command('root');
    registerProviderCommands(provider);
    const addCmd = provider.commands
      .find((c) => c.name() === 'provider')
      ?.commands.find((c) => c.name() === 'add');
    const flags = (addCmd?.options ?? []).map((o) => o.long);
    expect(flags).toContain('--token-env');
    expect(flags).not.toContain('--token');
  });

  it('rejects --token as an unknown option and stores nothing', async () => {
    await expect(add(['p1', '--provider', 'a/b', '--token', 'tok-secret'])).rejects.toThrow(
      /unknown option '--token'/
    );
    expect(addCloudProvider).not.toHaveBeenCalled();
    expect(askPassword).not.toHaveBeenCalled();
  });

  it('refuses without a variable or a terminal, and does not prompt', async () => {
    await expect(add(['p1', '--provider', 'a/b'])).rejects.toThrow(
      'commands.provider.add.tokenRequired'
    );
    expect(askPassword).not.toHaveBeenCalled();
    expect(addCloudProvider).not.toHaveBeenCalled();
  });

  it('prompts on a terminal when no variable is named, and trims the typed token', async () => {
    setTty(true);
    askPassword.mockResolvedValue(' typed-tok ');
    await add(['p1', '--provider', 'a/b']);
    expect(askPassword).toHaveBeenCalledTimes(1);
    expect(addCloudProvider).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ apiToken: 'typed-tok' })
    );
  });

  it('refuses an empty typed token', async () => {
    setTty(true);
    askPassword.mockResolvedValue('   ');
    await expect(add(['p1', '--provider', 'a/b'])).rejects.toThrow(
      'commands.provider.add.tokenEmpty'
    );
    expect(addCloudProvider).not.toHaveBeenCalled();
  });

  it('control: a named variable wins on a terminal, with no prompt', async () => {
    setTty(true);
    process.env.TEST_PROVIDER_TOKEN = 'tok-env';
    await add(['p1', '--provider', 'a/b', '--token-env', 'TEST_PROVIDER_TOKEN']);
    expect(askPassword).not.toHaveBeenCalled();
    expect(addCloudProvider).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ apiToken: 'tok-env' })
    );
  });

  it('leaves --token-env visible in the recorded command line', () => {
    const entry = getCommand('provider add');
    const masked = maskParams(entry, { 'token-env': 'MY_VAR', provider: 'a/b' });
    expect(masked).toEqual({ 'token-env': 'MY_VAR', provider: 'a/b' });
  });
});
