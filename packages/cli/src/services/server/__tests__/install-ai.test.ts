/**
 * The install `ai` step (PLAN-sma-onprem-ai OP6, Design A) against a scripted box: the flags, the fresh GPU probe, the
 * choice recorded in `ServerRecord.ai` and written as `AI_*` box values, and the refusals that come before the box changes.
 * The catalog and its verification are scripted here (install-ai-catalog.test.ts reads the signed fixture); the sizing
 * rule is the real one.
 */

import { readFileSync, rmSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  machines: [] as { name: string; config: { ip: string; user: string; datastore?: string } }[],
  repos: new Map<string, { repositoryGuid: string; networkId?: number }>(),
  catalog: vi.fn(),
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
    getLocalMachine: (name: string) => {
      const found = m.machines.find((x) => x.name === name);
      return found ? Promise.resolve(found.config) : Promise.reject(new Error('no machine'));
    },
    getLocalConfig: () => Promise.resolve({ machines: {}, certEmail: undefined }),
    getRepository: (name: string) => Promise.resolve(m.repos.get(name)),
  },
}));
vi.mock('../../repo/networks-on.js', () => ({ networksOf: () => Promise.resolve([2816]) }));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: () => Promise.resolve(undefined),
}));
vi.mock('../../machine/add-existing.js', () => ({ addExistingMachine: vi.fn() }));
vi.mock('../install-ai-catalog.js', () => ({ loadCatalog: m.catalog }));

import type { ServerPrompts } from '../../../utils/server-prompts.js';
import { outputService } from '../../core/output.js';
import type { SizingKv, SizingModel } from '../ai/sizing.js';
import { ServerError } from '../box.js';
import { ServerInstall } from '../install.js';
import { resolveAi } from '../install-ai.js';
import { loadRecord, serverStateDir } from '../state.js';
import { type FakeOptions, makeFake } from './fakes.js';

const BASE = {
  domain: 'acme.example.com',
  owner: 'owner@example.com',
  dnsWait: false,
  machine: 'm1',
};

const NO_PROMPTS = {} as ServerPrompts;

const pattern = (n: number): boolean[] => Array.from({ length: n }, (_, i) => i % 6 !== 5);
const heads = (n: number, global: number, swa: number): number[] =>
  Array.from({ length: n }, (_, i) => (i % 6 === 5 ? global : swa));
const gemma = (
  over: Partial<SizingKv> & Pick<SizingKv, 'blockCount' | 'headCountKv'>
): SizingKv => ({
  sharedKvLayers: 0,
  keyLength: 512,
  valueLength: 512,
  keyLengthSwa: 256,
  valueLengthSwa: 256,
  slidingWindow: 1024,
  swaPattern: pattern(over.blockCount),
  ...over,
});

/** The two smaller models of the sizing table: at 12 GB the 12B wins at 2 x 64k (R28). */
const MODELS: SizingModel[] = [
  {
    id: 'gemma-4-e4b',
    rank: 1,
    ctxMax: 131072,
    overheadMiB: 512,
    kv: gemma({ blockCount: 42, sharedKvLayers: 18, headCountKv: 2, slidingWindow: 512 }),
    files: [
      { quant: 'Q4_0-QAT', qat: true, bytes: 5154941280 },
      { quant: 'Q8_0', qat: false, bytes: 8031237344 },
    ],
  },
  {
    id: 'gemma-4-12b',
    rank: 2,
    ctxMax: 262144,
    overheadMiB: 512,
    kv: gemma({ blockCount: 48, headCountKv: heads(48, 1, 8) }),
    files: [
      { quant: 'Q4_0-QAT', qat: true, bytes: 6975879296 },
      { quant: 'Q6_K', qat: false, bytes: 9790000000 },
      { quant: 'Q8_0', qat: false, bytes: 12669641920 },
    ],
  },
];

const nvidia = (gb: number, over: Record<string, unknown> = {}) => ({
  vendor: 'nvidia',
  index: 0,
  uuid: 'GPU-12',
  name: `Fake ${gb} GB`,
  memory_total: `${gb * 1024} MiB`,
  memory_total_mib: gb * 1024,
  memory_free_mib: Math.round(gb * 1024 - Math.max(356, 0.03 * gb * 1024)),
  ...over,
});

const report = (gpus: unknown[]) =>
  JSON.stringify({ inventory: { gpus }, recorded: false, grants: [] });

/** The fake box answering `renet system gpu-list --live` with `gpus`, or failing with `fail`. */
function boxWith(gpus: unknown[], fakeOpts: FakeOptions = {}, fail?: string) {
  const fake = makeFake(fakeOpts);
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
    fake.calls.push(`ssh ${machine} gpu-list ${command.includes('--live') ? 'live' : 'recorded'}`);
    if (fail) return Promise.resolve({ code: 1, stdout: '', stderr: fail });
    return Promise.resolve({ code: 0, stdout: report(gpus), stderr: '' });
  };
  return fake;
}

function install(opts: Record<string, unknown>, fake: ReturnType<typeof makeFake>) {
  return new ServerInstall({ ...BASE, machineReadable: true, ...opts }, fake.deps, NO_PROMPTS);
}

const aiOf = () => loadRecord(BASE.domain)?.ai;
/** The `AI_*` values the settings step wrote, and nothing else it wrote. */
const aiEnvOf = (fake: ReturnType<typeof makeFake>) => {
  const values = fake.setEnv.find((v) => 'AI_MODE' in v) ?? {};
  return Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('AI_')));
};

beforeEach(() => {
  vi.clearAllMocks();
  m.machines = [{ name: 'm1', config: { ip: '203.0.113.10', user: 'admin' } }];
  m.repos = new Map();
  m.catalog.mockResolvedValue({ seq: 7, models: MODELS });
  rmSync(serverStateDir(), { recursive: true, force: true });
});

describe('the device of the AI', () => {
  const grants = (fake: ReturnType<typeof makeFake>) =>
    fake.calls.filter((call) => call.includes('repo gpu grant'));
  const asked = (answer: boolean) => ({ confirm: vi.fn(() => Promise.resolve(answer)) });
  const atTerminal = (fake: ReturnType<typeof makeFake>, prompts: object) => {
    fake.deps.isTTY = () => true;
    const opts = { ...BASE, storeDomain: 's3.acme.example.com', tls: 'letsencrypt' as const };
    return new ServerInstall(opts, fake.deps, prompts as ServerPrompts).run();
  };

  it('is given to the repository of the server alone, after it is made and before it starts', async () => {
    const fake = boxWith([nvidia(12)]);
    await install({}, fake).run();
    expect(grants(fake)).toEqual([
      expect.stringMatching(/repo gpu grant \S+@m1 --device nvidia\.com\/gpu=all$/),
    ]);
    const at = (words: string) => fake.calls.findIndex((call) => call.includes(words));
    expect(at('repo create')).toBeLessThan(at('repo gpu grant'));
    expect(at('repo gpu grant')).toBeLessThan(at('repo up'));
    expect(vi.mocked(outputService.info).mock.calls.flat().join()).toMatch(/ai\.devicePlan/);
  });

  it.each([
    ['--ai off', { ai: 'off' }, [nvidia(12)]],
    ['a machine without a GPU', {}, []],
  ])('is not given with %s', async (_what, opts, gpus) => {
    const fake = boxWith(gpus);
    await install(opts, fake).run();
    expect(grants(fake)).toEqual([]);
  });

  it('is asked for before the first step, and a no installs the server without the AI', async () => {
    const fake = boxWith([nvidia(12)]);
    const prompts = asked(false);
    prompts.confirm.mockImplementation(() => {
      expect(fake.calls).toEqual([]);
      return Promise.resolve(false);
    });
    await atTerminal(fake, prompts);
    expect(prompts.confirm).toHaveBeenCalledWith(
      expect.stringContaining('nvidia.com/gpu=all'),
      true
    );
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'flag' });
    expect(grants(fake)).toEqual([]);
    const yes = boxWith([nvidia(12)]);
    rmSync(serverStateDir(), { recursive: true, force: true });
    m.repos = new Map();
    await atTerminal(yes, asked(true));
    expect(grants(yes)).toHaveLength(1);
  });

  it('a model that was named stops on a machine without a GPU before the repository is made', async () => {
    const fake = boxWith([]);
    await expect(install({ ai: 'gemma-4-12b:Q4_0-QAT' }, fake).run()).rejects.toThrow(/no-gpu/);
    expect(fake.calls.some((call) => call.includes('repo create'))).toBe(false);
  });
});

describe('the ai step on a machine without a usable GPU (machine-readable, nothing asked)', () => {
  it('records mode off with its reason when the inventory holds no GPU, and writes AI_MODE=off alone', async () => {
    const fake = boxWith([]);
    const out = await install({}, fake).run();
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'no-gpu', measured: false });
    expect(out.ai).toBe('off');
    expect(aiEnvOf(fake)).toEqual({ AI_MODE: 'off' });
    expect(m.catalog).not.toHaveBeenCalled();
  });

  it('control: an AMD card is no GPU for the AI even when a size is reported', async () => {
    const fake = boxWith([nvidia(12, { vendor: 'amd' })]);
    await install({}, fake).run();
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'no-gpu' });
  });

  it('a failed probe turns auto off and names the failure', async () => {
    const fake = boxWith([], {}, 'renet: unknown flag --live');
    await install({}, fake).run();
    expect(aiOf()).toMatchObject({
      mode: 'off',
      reason: 'probe-failed',
      detail: 'renet: unknown flag --live',
    });
  });

  it('an unreadable catalog turns auto off, while an unexpected error still stops the install', async () => {
    m.catalog.mockRejectedValueOnce(new ServerError('HTTP 404'));
    await install({}, boxWith([nvidia(12)])).run();
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'catalog', detail: 'HTTP 404' });

    rmSync(serverStateDir(), { recursive: true, force: true });
    m.repos = new Map();
    m.catalog.mockRejectedValueOnce(new TypeError('boom'));
    await expect(install({}, boxWith([nvidia(12)])).run()).rejects.toThrow('boom');
  });

  it('a card too small for any model turns auto off with the sizing numbers', async () => {
    await install({}, boxWith([nvidia(2)])).run();
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'too-small' });
    expect(aiOf()?.detail).toMatch(/needs \d+ MiB against a budget of/);
  });

  it('--ai off never probes the machine', async () => {
    const fake = boxWith([nvidia(12)]);
    await install({ ai: 'off' }, fake).run();
    expect(aiOf()).toMatchObject({ mode: 'off', reason: 'flag' });
    expect(fake.calls.some((c) => c.includes('gpu-list'))).toBe(false);
  });

  it('an air-gapped run reads no catalog and probes nothing', async () => {
    const fake = boxWith([nvidia(12)]);
    expect(await resolveAi(fake.deps, 'm1', { kind: 'auto' }, true)).toMatchObject({
      mode: 'off',
      reason: 'offline',
    });
    expect(fake.calls).toEqual([]);
  });
});

describe('the ai step on a 12 GB card', () => {
  it('records the 12 GB row (12B Q4_0-QAT, 2 x 64k, f16) from a live probe and writes the AI_* values', async () => {
    const fake = boxWith([nvidia(12)]);
    const out = await install({}, fake).run();
    expect(fake.calls).toContain('ssh m1 gpu-list live');
    expect(aiOf()).toMatchObject({
      mode: 'auto',
      model: 'gemma-4-12b',
      quant: 'Q4_0-QAT',
      slots: 2,
      ctx: 65536,
      kv: 'f16',
      catalogSeq: 7,
      gpuUuid: 'GPU-12',
      measured: false,
    });
    expect(out.ai).toBe('auto');
    expect(aiEnvOf(fake)).toEqual({
      AI_MODE: 'auto',
      AI_MODEL: 'gemma-4-12b',
      AI_QUANT: 'Q4_0-QAT',
      AI_SLOTS: '2',
      AI_CTX: '65536',
      AI_KV: 'f16',
    });
  });

  it('sizes a multi-GPU box on its largest card', async () => {
    const fake = boxWith([nvidia(8, { uuid: 'GPU-8' }), nvidia(12), nvidia(4, { uuid: 'GPU-4' })]);
    await install({}, fake).run();
    expect(aiOf()).toMatchObject({ gpuUuid: 'GPU-12', slots: 2 });
  });

  it('the ai step is recorded as done, so a rerun does not probe again', async () => {
    const fake = boxWith([nvidia(12)]);
    await install({}, fake).run();
    const probes = () => fake.calls.filter((c) => c.includes('gpu-list')).length;
    expect(probes()).toBe(1);
    expect(Object.keys(loadRecord(BASE.domain)?.steps ?? {})).toContain('ai');
    await install({}, fake).run();
    expect(probes()).toBe(1);
  });
});

describe('a named model (--ai <model>:<quant> with --ai-slots, --ai-ctx, --ai-kv)', () => {
  it('records and writes a custom value that fits', async () => {
    const fake = boxWith([nvidia(12)]);
    await install(
      { ai: 'gemma-4-12b:Q4_0-QAT', aiSlots: '1', aiCtx: '32768', aiKv: 'q8_0' },
      fake
    ).run();
    expect(aiOf()).toMatchObject({
      mode: 'custom',
      model: 'gemma-4-12b',
      quant: 'Q4_0-QAT',
      slots: 1,
      ctx: 32768,
      kv: 'q8_0',
    });
    expect(aiEnvOf(fake)).toMatchObject({ AI_MODE: 'custom', AI_SLOTS: '1', AI_KV: 'q8_0' });
  });

  it('refuses a value that does not fit, naming the largest that does, before the repository is created or any value written', async () => {
    const fake = boxWith([nvidia(12)]);
    await expect(
      install({ ai: 'gemma-4-12b:Q4_0-QAT', aiSlots: '8', aiCtx: '65536' }, fake).run()
    ).rejects.toThrow(/ai: .*doesNotFit.*the largest that fits is \d+ slot\(s\)/s);
    expect(fake.calls.some((c) => c.startsWith('rdc repo create'))).toBe(false);
    expect(fake.setEnv).toEqual([]);
    expect(aiOf()).toBeUndefined();
  });

  it('refuses a named model on a machine with no GPU instead of turning off', async () => {
    await expect(install({ ai: 'gemma-4-12b:Q4_0-QAT' }, boxWith([])).run()).rejects.toThrow(
      /customUnavailable.*no-gpu/s
    );
  });

  it('refuses a model the catalog does not hold', async () => {
    await expect(install({ ai: 'no-such:Q4_0' }, boxWith([nvidia(12)])).run()).rejects.toThrow(
      /doesNotFit.*unknown model no-such/s
    );
  });
});

describe('the flags are checked before any call is made', () => {
  it.each([
    [{ ai: 'gemma' }, /badAi/],
    [{ ai: 'gemma:' }, /badAi/],
    [{ ai: ':Q4' }, /badAi/],
    [{ ai: 'gemma:Q4 QAT' }, /badAi/],
    [{ ai: 'm:q', aiSlots: 'two' }, /notWhole.*--ai-slots/s],
    [{ ai: 'm:q', aiCtx: '0' }, /notWhole.*--ai-ctx/s],
    [{ ai: 'm:q', aiKv: 'q4' }, /badKv/],
    [{ aiSlots: '2' }, /tuningNeedsModel.*--ai-slots/s],
    [{ ai: 'off', aiCtx: '4096', aiKv: 'f16' }, /tuningNeedsModel.*--ai-ctx, --ai-kv/s],
  ])('%j is refused', async (opts, message) => {
    const fake = boxWith([nvidia(12)]);
    await expect(install(opts, fake).run()).rejects.toThrow(message);
    expect(fake.calls).toEqual([]);
  });

  it('control: --ai auto and a well-formed named model pass the check', async () => {
    await expect(install({ ai: 'auto' }, boxWith([nvidia(12)])).run()).resolves.toBeDefined();
    rmSync(serverStateDir(), { recursive: true, force: true });
    m.repos = new Map();
    await expect(
      install(
        { ai: 'gemma-4-12b:Q4_0-QAT', aiSlots: '1', aiCtx: '32768' },
        boxWith([nvidia(12)])
      ).run()
    ).resolves.toBeDefined();
  });
});

describe('the ai step source', () => {
  it('runs after setup and before settings in the declared step order', () => {
    const src = readFileSync(new URL('../install-options.ts', import.meta.url), 'utf8');
    expect(src.indexOf("'setup'")).toBeLessThan(src.indexOf("'ai'"));
    expect(src.indexOf("'ai'")).toBeLessThan(src.indexOf("'settings'"));
  });
});
