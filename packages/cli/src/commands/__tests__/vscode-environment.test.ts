/** VS Code opens without the environment of the repository when it cannot be written on the machine, and the command says so. */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { setUp, warnings, connection } = vi.hoisted(() => ({
  setUp: vi.fn(),
  warnings: [] as string[],
  connection: { setup: vi.fn(), cleanup: vi.fn() },
}));

vi.mock('../../remote/vscode/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../remote/vscode/index.js')>()),
  ensureVSCodeEnvSetup: setUp,
}));
vi.mock('../../remote/ssh/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../remote/ssh/index.js')>()),
  SSHConnection: class {
    sshOptions: string[] = [];
    setup = connection.setup;
    cleanup = connection.cleanup;
  },
}));
vi.mock('../../services/core/output.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../services/core/output.js')>();
  real.outputService.warn = (text: string) => void warnings.push(text);
  return real;
});

const { setupRemoteEnvironment } = await import('../vscode.js');

const details = {
  host: '192.0.2.1',
  port: 22,
  user: 'ops',
  universalUser: 'rediacc',
  datastore: WK_DATASTORE_PATH,
  environment: { DOCKER_HOST: 'unix:///x' },
} as unknown as Parameters<typeof setupRemoteEnvironment>[0];

beforeEach(() => {
  warnings.length = 0;
  setUp.mockReset().mockResolvedValue({ success: true });
  connection.setup.mockReset().mockResolvedValue(undefined);
  connection.cleanup.mockReset().mockResolvedValue(undefined);
});

describe('the environment of the repository in VS Code', () => {
  it('is written without a word', async () => {
    await setupRemoteEnvironment(details, 'app');
    expect(setUp).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
  });

  it.each([
    [
      'the machine refuses it',
      () => setUp.mockResolvedValue({ success: false, error: 'no space left\n' }),
    ],
    [
      'the machine cannot be reached',
      () => connection.setup.mockRejectedValue(new Error('no space left')),
    ],
  ])('is named as missing once when %s, and VS Code still opens', async (_name, arrange) => {
    arrange();
    await expect(setupRemoteEnvironment(details, 'app')).resolves.toBeUndefined();
    expect(warnings).toEqual([
      expect.stringMatching(/no environment of the repository.*no space left$/),
    ]);
    expect(connection.cleanup).toHaveBeenCalledOnce();
  });
});
