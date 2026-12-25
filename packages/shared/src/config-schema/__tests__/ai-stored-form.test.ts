/**
 * The two stored forms of the AI providers: one sealed leaf for all, or one per provider, so that an AI request can
 * carry the key of the one it uses and no other (operator ruling of 2026-12-25). Both are read, and keys are cut
 * for the leaves a config really holds. In the document the providers stand at `/ai/providers/<name>` in both.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  cutSliceKeys,
  type EncryptedConfigPayload,
  type FullConfig,
  generateCek,
  generateConfigKey,
  generateSdkMaster,
  leafPointer,
  sdkDerive,
  selectiveDecryptSlice,
  selectiveEncrypt,
  unwrapEnvelopeConfigKey,
} from '../../config-crypto/index.js';
import { cuttableLeaves, leafPointersOf, wireSections } from '../../config-slices/index.js';
import { normalizeV3Document } from '../normalize.js';
import {
  aiStoredFormOf,
  buildCommitEntries,
  buildConfigPushPayload,
  decryptConfigPullPayload,
  fromFullConfig,
  leavesAsStored,
  storedLeavesOf,
  toFullConfig,
  UnknownStoredFormError,
} from '../payload.js';
import { type RdcConfig, RdcConfigSchema } from '../schemas.js';
import { pathsToCommit } from '../walker.js';

const ID = '7c8d1e9f-2a3b-4c5d-8e6f-1a2b3c4d5e6f';
const BINDING = { storeId: 'store-ai', configId: ID, teamId: null };
const CAPABILITIES = { tools: true, streaming: true, parallelToolCalls: true, vision: false };
const FORMATS = {
  own: { format: 'anthropic-messages', authScheme: 'x-api-key', key: 'key-of-own-provider' },
  'my / odd~name': { format: 'openai-chat', authScheme: 'bearer', key: 'key-of-odd-provider' },
  gateway: {
    format: 'openai-chat',
    authScheme: 'bearer',
    byokOnly: true,
    headers: { 'cf-aig-authorization': 'Bearer token-of-gateway' },
  },
} as const;
const providers = Object.fromEntries(
  Object.entries(FORMATS).map(([name, profile]) => [
    name,
    { ...profile, baseURL: 'https://llm.example.com/v1', model: 'm', capabilities: CAPABILITIES },
  ])
);

const configWith = (ai?: unknown): RdcConfig =>
  ({
    schemaVersion: 3,
    id: ID,
    version: 1,
    resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } }, repositories: {} },
    encryption: { mode: 'plaintext' },
    ...(ai === undefined ? {} : { ai }),
  }) as RdcConfig;

/** JSON with every object's keys sorted, so equal text means equal documents. */
const sorted = (value: unknown): string =>
  JSON.stringify(value, (_key, part) =>
    part !== null && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part
  );

let k: { cek: CryptoKey; sdkDerived: CryptoKey };
beforeAll(async () => {
  k = { cek: await generateCek(), sdkDerived: await sdkDerive(generateSdkMaster(), 1) };
});

const push = (config: RdcConfig) =>
  buildConfigPushPayload(config, {
    ...k,
    storeId: BINDING.storeId,
    version: 2,
    sdkEpoch: 1,
    cekGeneration: 1,
  });
const open = (payload: EncryptedConfigPayload) =>
  decryptConfigPullPayload(payload, { ...k, binding: BINDING });

/** `config` with its providers in one leaf for all, or in one leaf each: the two forms a store can hold. */
async function pushAs(
  form: 'together' | 'each',
  config: RdcConfig
): Promise<EncryptedConfigPayload> {
  const full = toFullConfig(config, { version: 2, sdkEpoch: 1 }) as Record<string, unknown>;
  const { providers: own, ...rest } = config.ai ?? { providers: {} };
  const each = Object.keys(own).length > 0 && form === 'each';
  const sections = each
    ? { ...full, ai: { ...rest, providers: {} }, aiProviders: own }
    : { ...full, ai: config.ai, aiProviders: undefined };
  const present = Object.fromEntries(
    Object.entries(sections).filter(([, value]) => value !== undefined)
  );
  return selectiveEncrypt(present as unknown as FullConfig, k.sdkDerived, k.cek, {
    sdkEpoch: 1,
    storeId: BINDING.storeId,
    commitEntries: buildCommitEntries(config),
    configKey: { key: await generateConfigKey(), version: 1, cekGeneration: 1 },
  });
}

async function openSlice(payload: EncryptedConfigPayload, pointers: string[]) {
  const contentKey = await unwrapEnvelopeConfigKey(payload.envelope, k.cek, BINDING);
  const configKeyVersion = payload.envelope.configKeyVersion as number;
  const slice = await cutSliceKeys(contentKey, { ...BINDING, configKeyVersion }, pointers);
  return selectiveDecryptSlice(payload, slice, k.sdkDerived, BINDING);
}

const leavesIn = (payload: EncryptedConfigPayload): string[] =>
  Object.keys((JSON.parse(payload.encryptedBlob) as { leaves: object }).leaves);

const FORMS = ['together', 'each'] as const;

describe('the document is the same after a push and a pull, in either form', () => {
  it.each([
    ['every kind of provider and a default', { providers, default: 'own' }],
    ['no default', { providers }],
    ['a Rediacc model as the default', { providers, default: 'rediacc:standard' }],
    ['no provider left', { providers: {} }],
    ['no provider left and a default', { providers: {}, default: 'rediacc:standard' }],
    ['no AI settings', undefined],
  ])('%s', async (_name, ai) => {
    const config = configWith(ai);
    const written = [
      await push(config),
      await pushAs('together', config),
      await pushAs('each', config),
    ];
    for (const payload of written) {
      const pulled = fromFullConfig(await open(payload));
      expect(sorted({ ...pulled, version: 1 })).toBe(sorted(config));
      expect(pathsToCommit(pulled)).toEqual(pathsToCommit(config));
      expect(RdcConfigSchema.safeParse(pulled).success).toBe(true);
    }
  });
});

describe('one sealed leaf per provider', () => {
  it('opens one provider and shows nothing of the others', async () => {
    const payload = await pushAs('each', configWith({ providers, default: 'own' }));
    const opened = await openSlice(payload, ['/aiProviders/own', '/ai/default']);
    expect(fromFullConfig(opened).ai).toEqual({
      default: 'own',
      providers: { own: providers.own },
    });
    expect(JSON.stringify(opened)).not.toMatch(/key-of-odd-provider|token-of-gateway/);
  });

  it('shows the server how many leaves there are, and no name of a provider', async () => {
    const one = leavesIn(await pushAs('each', configWith({ providers: { own: providers.own } })));
    const payload = await pushAs('each', configWith({ providers }));
    const ids = leavesIn(payload);
    expect(ids).toHaveLength(one.length + 2);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9+/_=-]{22,}$/);
    const seen = JSON.stringify(payload);
    for (const word of ['gateway', 'odd~name', 'aiProviders', 'llm.example.com', 'key-of-']) {
      expect(seen, word).not.toContain(word);
    }
  });
});

describe('what a build writes', () => {
  it('is one leaf per provider, also for a config read in the older form', async () => {
    const config = configWith({ providers, default: 'own' });
    const each = Object.keys(providers).map((name) => leafPointer('aiProviders', name));
    for (const read of [config, fromFullConfig(await open(await pushAs('together', config)))]) {
      const stored = storedLeavesOf(await open(await push(read)));
      expect(stored).toEqual(expect.arrayContaining(['/ai/default', ...each]));
      // The empty record beside them keeps a build that does not know the section able to parse the config.
      expect((await openSlice(await push(read), ['/ai/providers'])).ai).toEqual({ providers: {} });
    }
  });
});

describe('keys are cut for the leaves a config really holds', () => {
  const config = configWith({ providers, default: 'own' });
  const NAMED = [
    ['the leaf for all', ['/ai/default', '/ai/providers']],
    ['the leaf of one', ['/ai/default', '/aiProviders/own']],
  ] as const;

  it.each(NAMED)('%s opens in both stored forms', async (_name, wanted) => {
    for (const form of FORMS) {
      const payload = await pushAs(form, config);
      const stored = storedLeavesOf(await open(payload));
      const opened = await openSlice(payload, leavesAsStored(wanted, stored));
      expect(fromFullConfig(opened).ai).toMatchObject({
        default: 'own',
        providers: { own: providers.own },
      });
    }
  });

  it('control: without that, the leaf for all opens to no provider, and the leaf of one fails the run', async () => {
    const each = await openSlice(await pushAs('each', config), ['/ai/providers']);
    expect(fromFullConfig(each).ai).toEqual({ providers: {} });
    const together = await pushAs('together', config);
    await expect(openSlice(together, ['/aiProviders/own'])).rejects.toThrow('not carried');
  });

  it('refuses by name what it does not find in a form it knows', () => {
    expect(() => leavesAsStored(['/machines/m1'], ['/machineParts/m1'])).toThrow(
      UnknownStoredFormError
    );
    expect(() => leavesAsStored(['/ai/providers'], ['/ai/default'])).toThrow('/ai/providers');
  });

  it('every leaf of a config is found, so no other kind of leaf has a second form', async () => {
    const sections = wireSections(config);
    const { leaves } = cuttableLeaves(leafPointersOf(sections), sections);
    const stored = storedLeavesOf(await open(await push(config)));
    expect(leavesAsStored(leaves, stored)).toEqual(leaves);
  });
});

describe('a build that does not know the present form', () => {
  /** What a build before 2026-12-25 makes of it: the section it does not know stays, and no provider shows. */
  const readByOldBuild = (decrypted: FullConfig): RdcConfig => {
    const { aiProviders, ...known } = decrypted as FullConfig & { aiProviders?: unknown };
    return { ...fromFullConfig(known as FullConfig), aiProviders } as unknown as RdcConfig;
  };

  it('parses the config, shows no providers, and knows none of their commitments when it writes', async () => {
    const stored = await push(configWith({ providers, default: 'own' }));
    const seen = readByOldBuild(await open(stored));
    expect(seen.ai).toEqual({ default: 'own', providers: {} });
    expect(RdcConfigSchema.safeParse(seen).success).toBe(true);
    // The server's rule (config.service.ts `checkCommitmentContinuity`, proven against the server in the account
    // tests): a stored field is committed again or proven deleted. This write names neither for the three secrets.
    const kept = new Set(pathsToCommit(seen));
    const lost = pathsToCommit(configWith({ providers })).filter((path) => !kept.has(path));
    expect(lost).toHaveLength(3);
  });

  it('its cached file opens with the providers of both places, its own first', async () => {
    const cached = readByOldBuild(
      await open(await push(configWith({ providers, default: 'own' })))
    );
    expect(normalizeV3Document(cached).ai).toEqual({ providers, default: 'own' });
    // A person added one and changed one in that build: nothing that stands only in one place is lost.
    const added = { ...providers.own, key: 'key-added-there' };
    const changed = { ...providers.own, key: 'key-changed-there' };
    const both = { ...cached, ai: { default: 'own', providers: { added, own: changed } } };
    expect(normalizeV3Document(both).ai).toEqual({
      default: 'own',
      providers: { ...providers, added, own: changed },
    });
  });

  it('a section left in a document is never written', async () => {
    const deleted = { ...configWith({ providers: {} }), aiProviders: providers } as RdcConfig;
    const saved = await open(await push(deleted));
    expect(storedLeavesOf(saved).filter((leaf) => leaf.startsWith('/aiProviders'))).toEqual([]);
    expect(fromFullConfig(saved).ai).toEqual({ providers: {} });
  });

  it('mixed with other names holds the providers of both', () => {
    const full = toFullConfig(configWith({ providers }), { version: 2, sdkEpoch: 1 });
    const mixed = { ...full, ai: { providers: { extra: providers.own } } } as FullConfig;
    expect(fromFullConfig(mixed).ai).toEqual({ providers: { ...providers, extra: providers.own } });
  });

  it('stores nothing but the empty record beside providers without a default, and for none at all', () => {
    const sectionsOf = (ai: unknown) => {
      const { ai: root, aiProviders } = toFullConfig(configWith(ai), {
        version: 2,
        sdkEpoch: 1,
      }) as FullConfig & { aiProviders?: unknown };
      return { root, aiProviders };
    };
    expect(sectionsOf({ providers })).toEqual({ root: { providers: {} }, aiProviders: providers });
    expect(sectionsOf({ providers: {} })).toEqual({
      root: { providers: {} },
      aiProviders: undefined,
    });
    expect(sectionsOf(undefined)).toEqual({ root: undefined, aiProviders: undefined });
  });

  it('writes the older form beside the present one, which is known as mixed and settled by a save', async () => {
    const newKey = { own: { ...providers.own, key: 'key-of-own-newer' } };
    const full = toFullConfig(configWith({ providers }), { version: 2, sdkEpoch: 1 });
    const mixed = { ...full, ai: { providers: newKey } } as FullConfig;
    expect(aiStoredFormOf(mixed)).toBe('mixed');
    const document = fromFullConfig(mixed);
    expect(document.ai?.providers.own).toEqual(newKey.own);
    const saved = await open(await push(document));
    expect(aiStoredFormOf(saved)).toBe('each');
    const opened = await openSlice(await push(document), ['/aiProviders/own']);
    expect(fromFullConfig(opened).ai?.providers).toEqual(newKey);
  });

  it('names the form of the others', async () => {
    const config = configWith({ providers });
    expect(aiStoredFormOf(await open(await pushAs('together', config)))).toBe('together');
    expect(aiStoredFormOf(await open(await push(config)))).toBe('each');
    expect(aiStoredFormOf(await open(await push(configWith({ providers: {} }))))).toBe('each');
    expect(aiStoredFormOf(await open(await push(configWith())))).toBe('each');
  });
});
