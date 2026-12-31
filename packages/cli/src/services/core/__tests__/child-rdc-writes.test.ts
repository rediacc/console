/** A child rdc that writes the config is a real process here. What it wrote is what this process reads afterwards. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const home = vi.hoisted(() => ({ dir: '', argv1: process.argv[1] }));
home.dir = mkdtempSync(path.join(tmpdir(), 'child-rdc-'));
vi.stubEnv('XDG_CONFIG_HOME', home.dir);

const { configFileStorage } = await import('../../../adapters/config-file-storage.js');
const { setConfigNameOverride } = await import('../../config/config-name.js');
const { configService } = await import('../../config/config-resources.js');
const { childMachineSteps } = await import('../../forensics/machine-steps.js');
const { locateRepo } = await import('../../server/box.js');
const { liveServerDeps } = await import('../../server/deps.js');

const FILE = path.join(home.dir, 'rediacc', 'work.json');
const APP = {
  placement: { machine: 'm1' },
  grand: 'latest',
  tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
};
const config = (repositories: object) => ({
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-000000000001',
  version: 1,
  encryption: { mode: 'plaintext' },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'u' } }, repositories },
  state: { repos: { shop: { latest: { networkId: 2816 } } } },
});

beforeEach(async () => {
  mkdirSync(path.dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(config({})));
  const child = path.join(home.dir, 'child.cjs');
  writeFileSync(
    child,
    `require('node:fs').writeFileSync(${JSON.stringify(FILE)}, ${JSON.stringify(JSON.stringify(config({ shop: APP })))});`
  );
  process.argv[1] = child;
  setConfigNameOverride('work');
  configFileStorage.clearCache();
  configService.resetResourceView();
  expect(await configService.listRepositories()).toEqual([]);
});
afterAll(() => {
  process.argv[1] = home.argv1;
  setConfigNameOverride(null);
  vi.unstubAllEnvs();
  rmSync(home.dir, { recursive: true, force: true });
});

it('server install finds the repository that its child has made', async () => {
  expect(await liveServerDeps().rdc(['repo', 'create', 'shop'])).toMatchObject({ code: 0 });
  await expect(locateRepo('shop', 'm1')).resolves.toMatchObject({ machine: 'm1' });
});

it('the steps of an investigation read what their child has written', async () => {
  expect(await childMachineSteps.fork('shop', 'look')).toEqual({ ok: true });
  expect((await configService.listRepositories()).map(({ name }) => name)).toEqual(['shop:latest']);
});
