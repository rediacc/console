/**
 * `machine provision` finds its OpenTofu state by the machine's name alone (finding #dc29a962): a folder that holds the
 * server of another config is refused before anything in it changes.
 */

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  root: '',
  id: 'config-a',
  machines: {} as Record<string, { ip: string }>,
  applied: 0,
}));

vi.mock('@rediacc/shared/paths', async (original) => {
  const { mkdtempSync: make } = await import('node:fs');
  const { tmpdir: tmp } = await import('node:os');
  const { join: path } = await import('node:path');
  h.root = make(path(tmp(), 'state-owner-'));
  return {
    ...(await original<typeof import('@rediacc/shared/paths')>()),
    getConfigDir: () => h.root,
  };
});
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({
        id: h.id,
        resources: { machines: h.machines, cloudProviders: { p: { apiToken: 't' } } },
      }),
    getLocalConfig: () => Promise.resolve({ ssh: {}, sshPublicKey: 'ssh-ed25519 A', machines: {} }),
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: vi.fn(), success: vi.fn() },
}));
vi.mock('../provider-resolver.js', () => ({ resolveProviderMapping: () => ({ regionAttr: 'r' }) }));
vi.mock('../tf-generator.js', () => ({ generateTfJson: () => ({}) }));
vi.mock('../executor.js', () => ({
  TofuExecutor: class {
    static resolveBinary = () => Promise.resolve('tofu');
    constructor(private readonly dir: string) {}
    writeConfig = () => {
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(join(this.dir, 'main.tf.json'), 'new');
      return Promise.resolve();
    };
    init = () => Promise.resolve();
    // The run ends here: only what comes before the apply is under test.
    apply = () => {
      h.applied += 1;
      return Promise.reject(new Error('applied'));
    };
  },
}));

import { createCloudMachine } from '../provision.js';
import { assertStateFolderOwn, recordStateOwner } from '../state-owner.js';

const folder = () => join(h.root, 'tofu', 'web');
const state = (ip?: string) =>
  JSON.stringify({ outputs: ip ? { ipv4: { value: ip } } : {}, resources: [{ type: 'server' }] });

function given(files: Record<string, string>): void {
  mkdirSync(folder(), { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder(), name), text);
}
const owner = (configId: string) => ({ 'rdc-owner.json': JSON.stringify({ configId }) });

/** Every file of the folder with its text. */
const content = () =>
  Object.fromEntries(
    readdirSync(folder()).map((f) => [f, readFileSync(join(folder(), f), 'utf8')])
  );

beforeEach(() => {
  rmSync(join(h.root, 'tofu'), { recursive: true, force: true });
  h.machines = {};
  h.applied = 0;
});
afterAll(() => rmSync(h.root, { recursive: true, force: true }));

describe('machine provision is refused and changes nothing', () => {
  it.each([
    ['a server this config does not have', { 'terraform.tfstate': state('9.9.9.9') }, {}],
    [
      'another address than this config has under that name',
      { 'terraform.tfstate': state('9.9.9.9') },
      { web: { ip: '1.2.3.4' } },
    ],
    [
      'the mark of another config, the same address or not',
      { 'terraform.tfstate': state('1.2.3.4'), ...owner('config-b') },
      { web: { ip: '1.2.3.4' } },
    ],
    ['resources nobody can place', { 'terraform.tfstate': state() }, {}],
    ['a state that cannot be read', { 'terraform.tfstate': '{' }, {}],
  ])('when the folder holds %s', async (_what, files, machines) => {
    given(files);
    h.machines = machines;
    const before = content();
    await expect(createCloudMachine('web', 'p')).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(/not this config's.*Nothing was changed.*move the folder/),
    });
    expect(h.applied).toBe(0);
    expect(content()).toEqual(before);
  });
});

describe('control: machine provision goes on', () => {
  it.each([
    ['a new name', undefined, {}],
    ['a folder without a state', { 'main.tf.json': 'old' }, {}],
    ['an emptied state', { 'terraform.tfstate': '{"outputs":{},"resources":[]}' }, {}],
    [
      'the server this config has',
      { 'terraform.tfstate': state('1.2.3.4') },
      { web: { ip: '1.2.3.4' } },
    ],
    [
      'its own run that stopped before the machine was added',
      { 'terraform.tfstate': state('9.9.9.9'), ...owner('config-a') },
      {},
    ],
  ])('with %s, and marks the folder as its own', async (_what, files, machines) => {
    if (files) given(files as Record<string, string>);
    h.machines = machines as Record<string, { ip: string }>;
    await expect(createCloudMachine('web', 'p')).rejects.toThrow('applied');
    expect(JSON.parse(content()['rdc-owner.json'])).toEqual({ configId: 'config-a' });
  });
});

it('a cluster folder counts every member address', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'state-owner-cluster-'));
  const outputs = { ipv4_cp_1: { value: '10.0.0.1' }, ipv4_w_1: { value: '10.0.0.2' } };
  writeFileSync(join(dir, 'terraform.tfstate'), JSON.stringify({ outputs }));
  const check = (addresses: string[]) =>
    assertStateFolderOwn(dir, { configId: 'config-a', addresses }, (found) => `holds ${found}`);
  await expect(check(['10.0.0.1'])).rejects.toThrow('holds 10.0.0.1, 10.0.0.2');
  await expect(check(['10.0.0.1', '10.0.0.2'])).resolves.toBeUndefined();
  // Its own run that stopped halfway: only one of the two members reached the config.
  await recordStateOwner(dir, 'config-a');
  await expect(check(['10.0.0.1'])).resolves.toBeUndefined();
  await expect(check(['10.0.0.9'])).rejects.toThrow('holds');
  await recordStateOwner(dir, 'config-b');
  await expect(check(['10.0.0.1', '10.0.0.2'])).rejects.toThrow('holds');
  rmSync(dir, { recursive: true, force: true });
});
