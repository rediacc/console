/**
 * The offline install and upgrade of the bundled AI (PLAN-sma-onprem-ai OP8): the box's GPU is probed, the bundled
 * model that card serves is recorded in the install record, and only that chat file and the embedding model travel.
 */

import { rmSync, writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  machines: [] as { name: string; config: { ip: string; user: string } }[],
  repos: new Map<string, { repositoryGuid: string; networkId?: number }>(),
  keys: [] as { alg: 'ed25519'; key: string }[],
}));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listMachines: () => Promise.resolve(m.machines),
    getLocalMachine: (name: string) =>
      Promise.resolve(m.machines.find((x) => x.name === name)?.config),
    getLocalConfig: () => Promise.resolve({ machines: {}, certEmail: undefined }),
    getRepository: (name: string) => Promise.resolve(m.repos.get(name)),
  },
}));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));
vi.mock('../../machine/add-existing.js', () => ({ addExistingMachine: vi.fn() }));
vi.mock('../ai/catalog-keys.js', () => ({
  get PINNED_CATALOG_KEYS() {
    return m.keys;
  },
}));

import type { ServerPrompts } from '../../../utils/server-prompts.js';
import { serverBundle } from '../bundle/build.js';
import { ServerInstall } from '../install.js';
import { loadRecord, recordFile, serverStateDir } from '../state.js';
import { serverUpgrade } from '../verbs.js';
import { mirror, pub, sha, TIERS } from './ai-mirror.js';
import { BOX_KEY, certFor, type Fake, makeFake, signerOf } from './fakes.js';

const DOMAIN = 'acme.example.com';
const BUNDLE = '/bundles/acme';
const BASE = {
  machine: 'm1',
  domain: DOMAIN,
  owner: 'owner@example.com',
  offline: true,
  bundle: BUNDLE,
  tls: 'byo' as const,
  tlsCert: '/pki/host.crt',
  tlsKey: '/pki/host.key',
  tlsCa: '/pki/ca.crt',
  cert: '/certs/box.json',
};

const gpuReport = (gb: number) =>
  JSON.stringify({
    inventory: {
      gpus: [
        {
          vendor: 'nvidia',
          uuid: 'GPU-1',
          name: `Fake ${gb} GB`,
          memory_total_mib: gb * 1024,
          memory_free_mib: gb * 1024,
        },
      ],
    },
  });

async function box(gb: number | undefined, bundleOpts: { ai?: false } = {}): Promise<Fake> {
  m.keys = [{ alg: 'ed25519', key: pub }];
  const maker = makeFake({ release: mirror() });
  await serverBundle(maker.deps, { out: BUNDLE, tag: '1.2', ...bundleOpts });
  const fake = makeFake({
    files: {
      ...maker.files,
      '/pki/host.crt': 'CERT',
      '/pki/host.key': 'KEY',
      '/pki/ca.crt': 'CA',
      '/certs/box.json': Buffer.from(certFor(BOX_KEY), 'base64').toString('utf-8'),
    },
  });
  const rdc = fake.deps.rdc;
  fake.deps.rdc = (argv) => {
    if (argv[0] === 'repo' && argv[1] === 'create') {
      m.repos.set(argv[2], { repositoryGuid: 'guid-1', networkId: 2816 });
    }
    return rdc(argv);
  };
  const ssh = fake.deps.ssh;
  fake.deps.ssh = (machine, command, stdin) => {
    if (!command.includes('gpu-list')) return ssh(machine, command, stdin);
    fake.calls.push(`ssh ${machine} gpu-list`);
    return Promise.resolve(
      gb === undefined
        ? { code: 0, stdout: JSON.stringify({ inventory: { gpus: [] } }), stderr: '' }
        : { code: 0, stdout: gpuReport(gb), stderr: '' }
    );
  };
  return fake;
}

const run = (fake: Fake, opts: Record<string, unknown> = {}) =>
  new ServerInstall(
    { ...BASE, signer: signerOf(fake.files, BUNDLE), ...opts },
    fake.deps,
    {} as ServerPrompts
  ).run();
const uploads = (fake: Fake) => fake.calls.filter((c) => c.startsWith('rdc repo sync upload'));
const body = (id: string) => TIERS.find((t) => t.id === id)?.body ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  m.machines = [{ name: 'm1', config: { ip: '192.168.111.12', user: 'admin' } }];
  m.repos = new Map();
  rmSync(serverStateDir(), { recursive: true, force: true });
});

describe('an offline install with a bundled AI', () => {
  it('a 12 GB inventory records the 12B model and uploads one chat file and the embedding model', async () => {
    const fake = await box(12);
    await run(fake);
    expect(loadRecord(DOMAIN)?.ai).toMatchObject({ mode: 'auto', model: 'fx-12b', quant: 'Q4_0' });
    const sent = uploads(fake).filter((c) => c.includes('data/ai/models/'));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain(`ai/objects/${sha(body('fx-12b'))}`);
    expect(sent[0]).toContain('--remote-file data/ai/models/chat.gguf');
    expect(sent[1]).toContain(`ai/objects/${sha(body('fx-embed'))}`);
    expect(sent.join('\n')).not.toContain(sha(body('fx-27b')));
  });

  it('a box with no GPU records off and uploads no model', async () => {
    const fake = await box(undefined);
    await run(fake);
    expect(loadRecord(DOMAIN)?.ai).toMatchObject({ mode: 'off', reason: 'no-gpu' });
    expect(uploads(fake).filter((c) => c.includes('data/ai/models/'))).toEqual([]);
  });

  it('a bundle built with --no-ai records off for offline, as before', async () => {
    const fake = await box(12, { ai: false });
    await run(fake);
    expect(loadRecord(DOMAIN)?.ai).toMatchObject({ mode: 'off', reason: 'offline' });
    expect(uploads(fake).filter((c) => c.includes('data/ai/models/'))).toEqual([]);
  });
});

describe('an offline upgrade with a bundled AI', () => {
  it("copies the recorded card's model again, and nothing for a record that is off", async () => {
    const fake = await box(12);
    await run(fake);
    const before = uploads(fake).length;
    await serverUpgrade(
      fake.deps,
      { domain: DOMAIN, machine: 'm1' },
      {
        bundle: BUNDLE,
        signer: signerOf(fake.files, BUNDLE),
      }
    );
    const sent = uploads(fake)
      .slice(before)
      .filter((c) => c.includes('data/ai/models/'));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain(`ai/objects/${sha(body('fx-12b'))}`);
  });

  it('records the model the new bundle put on the box, and writes its AI_* values', async () => {
    const fake = await box(12);
    await run(fake);
    expect(loadRecord(DOMAIN)?.ai?.model).toBe('fx-12b');
    const maker = makeFake({ release: mirror() });
    await serverBundle(maker.deps, { out: '/bundles/small', tag: '1.3', aiModel: 'fx-4b:Q4_0' });
    Object.assign(fake.files, maker.files);
    await serverUpgrade(
      fake.deps,
      { domain: DOMAIN, machine: 'm1' },
      {
        bundle: '/bundles/small',
        signer: signerOf(fake.files, '/bundles/small'),
      }
    );
    expect(loadRecord(DOMAIN)?.ai).toMatchObject({ mode: 'auto', model: 'fx-4b', quant: 'Q4_0' });
    expect(fake.setEnv.at(-1)).toMatchObject({ AI_MODEL: 'fx-4b' });
  });
  it('leaves the record on the old model when the restart fails', async () => {
    const fake = await box(12);
    await run(fake);
    const maker = makeFake({ release: mirror() });
    await serverBundle(maker.deps, { out: '/bundles/small', tag: '1.3', aiModel: 'fx-4b:Q4_0' });
    Object.assign(fake.files, maker.files);
    const rdc = fake.deps.rdc;
    fake.deps.rdc = (argv) =>
      argv[0] === 'repo' && argv[1] === 'up'
        ? Promise.resolve({ code: 1, stdout: '', stderr: 'up failed' })
        : rdc(argv);
    await expect(
      serverUpgrade(
        fake.deps,
        { domain: DOMAIN, machine: 'm1' },
        {
          bundle: '/bundles/small',
          signer: signerOf(fake.files, '/bundles/small'),
        }
      )
    ).rejects.toThrow();
    expect(loadRecord(DOMAIN)?.ai?.model).toBe('fx-12b');
  });

  it("takes the bundle's slots, context and kv when the model and quant are unchanged", async () => {
    const fake = await box(12);
    await run(fake);
    const record = loadRecord(DOMAIN);
    const chosen = record?.ai;
    expect(chosen).toBeDefined();
    writeFileSync(
      recordFile(DOMAIN),
      JSON.stringify({ ...record, ai: { ...chosen, slots: 99, ctx: 1234 } })
    );
    await serverUpgrade(
      fake.deps,
      { domain: DOMAIN, machine: 'm1' },
      {
        bundle: BUNDLE,
        signer: signerOf(fake.files, BUNDLE),
      }
    );
    expect(loadRecord(DOMAIN)?.ai).toMatchObject({ slots: chosen?.slots, ctx: chosen?.ctx });
    expect(fake.setEnv.at(-1)).toMatchObject({
      AI_SLOTS: String(chosen?.slots),
      AI_CTX: String(chosen?.ctx),
    });
  });
});
