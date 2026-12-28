/** While the editor of `rdc config edit` is open, another command makes an app. The edit keeps it. */
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { afterAll, expect, it, vi } from 'vitest';

// Before the imports below, which read it.
vi.stubEnv('XDG_CONFIG_HOME', mkdtempSync(join(tmpdir(), 'edit-meanwhile-')));
afterAll(() => void vi.unstubAllEnvs());
const editor = vi.hoisted(() => ({ open: vi.fn<(file: string) => Promise<void>>() }));
vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../../utils/editor-launcher.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  openEditor: (file: string) => editor.open(file),
}));

const { configFileStorage } = await import('../../../adapters/config-file-storage.js');
const { configService } = await import('../../../services/config/config-resources.js');
const { registerEditCommands } = await import('../edit.js');

const withApp = (config: RdcConfig, name: string, n: number): RdcConfig => {
  const record = { repositoryGuid: `00000000-0000-4000-8000-00000000000${n}`, credential: `k${n}` };
  const repositories = {
    ...config.resources?.repositories,
    [name]: { grand: 'latest', tags: { latest: record } },
  };
  return { ...config, resources: { ...config.resources, repositories } };
};

it('an edit of another part keeps the app that was made while the editor was open', async () => {
  const name = 'edited';
  await configFileStorage.init(name);
  configService.setRuntimeConfig(name);
  await configFileStorage.update(name, (config) => withApp(config, 'mail', 1));
  editor.open.mockImplementation(async (file) => {
    await configFileStorage.update(name, (config) => withApp(config, 'shop', 2));
    const text = readFileSync(file, 'utf8');
    const json = text.split('\n').filter((line) => !line.startsWith('//'));
    const edited = { ...JSON.parse(json.join('\n')), defaults: { pruneGraceDays: 9 } };
    writeFileSync(file, JSON.stringify(edited));
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
  });
  const program = new Command();
  registerEditCommands(program, program);
  await program.parseAsync(['edit'], { from: 'user' });

  const after = await configFileStorage.loadDecrypted(name);
  expect(after.defaults?.pruneGraceDays).toBe(9);
  expect(Object.keys(after.resources?.repositories ?? {})).toEqual(['mail', 'shop']);
});
