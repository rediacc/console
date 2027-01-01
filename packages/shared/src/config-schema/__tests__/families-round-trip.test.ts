/**
 * Every resource family must survive a push → pull round trip byte-faithfully.
 *
 * This is the test class that was missing when the v3 families shipped:
 * `toFullConfig` projected a hand-listed subset of `resources` into the
 * encrypted blob, so datastores, clusters, backupStrategies, and
 * deletedRepositories silently vanished on every config sync — real data loss,
 * discovered by e2e, invisible to every unit test because none carried a
 * fully-populated `resources`.
 *
 * The same class hit TOP-LEVEL sections: /account/userEmail is a COMMITTED
 * pointer (the CLI pushes its on-disk document with only `state` stripped),
 * but `account` was never projected — so a browser pull + editor re-push
 * committed fewer pointers than the server stored and anti-downgrade rejected
 * it as a spurious conflict. The commitment-set-equality test below is the
 * regression guard for that exact property.
 *
 * Both the family list and the top-level section list are enumerated
 * DYNAMICALLY from RdcConfigSchema, and the fixture is required to populate
 * every key: adding a new family or top-level section fails this test until
 * it is either carried or explicitly classified host-local, so a future
 * addition cannot silently vanish.
 */

import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ANTHROPIC_API_BASE,
  WK_DATASTORE_PATH,
  WK_PREVIEW_SAMPLE_ORIGIN,
} from '../../config/well-known.generated.js';
import { generateAesKey, generateCek } from '../../config-crypto/index.js';
import { fullConfigToRdcConfig } from '../../config-crypto/rotation.js';
import {
  buildConfigPushPayload,
  decryptConfigPullPayload,
  pathsToCommit,
  type RdcConfig,
  RdcConfigSchema,
} from '../index.js';

/** Every payload of this file lives in one store; a reader binds to the config it asked for. */
const STORE_ID = 'store-1';
function readerBinding(payload: { envelope: { id: string; teamId?: string } }) {
  return {
    storeId: STORE_ID,
    configId: payload.envelope.id,
    teamId: payload.envelope.teamId ?? null,
  };
}

/** The authoritative family list, straight from the schema. `storages` is a removed field the schema refuses (z.never), not a family. */
function resourceFamilyKeys(): string[] {
  const resources = RdcConfigSchema.shape.resources as z.ZodOptional<z.ZodObject<z.ZodRawShape>>;
  return Object.keys(resources.unwrap().shape).filter((key) => key !== 'storages');
}

/**
 * Every top-level RdcConfig section, classified. A section is either part of
 * the plaintext envelope, carried inside the encrypted blob, or device-local
 * (DEVICE_LOCAL_POINTERS: never synced, and therefore never committed).
 * A new top-level section syncs by default (T17); this list only pins the
 * fixture's expectations, device-local-registry.test.ts is the gate.
 */
const ENVELOPE_SECTIONS = ['schemaVersion', 'id', 'version'] as const;
const CARRIED_SECTIONS = [
  'account',
  'defaults',
  'credentials',
  'resources',
  'access',
  'console',
  'ai',
  'infra',
  'leftCopies',
  'state',
] as const;
const HOST_LOCAL_SECTIONS = ['encryption', 'remote', 'renetPath', 'preview'] as const;
/** Sections only a local-file config may carry: RdcConfigSchema refuses them beside `remote` (the policy ceiling, D24). */
const LOCAL_FILE_ONLY_SECTIONS = ['policy'] as const;

/**
 * A config populating EVERY resource family (schema-validated below, so a
 * schema change that invalidates it fails loudly rather than testing garbage).
 */
function allFamiliesConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '7c8d1e9f-2a3b-4c5d-8e6f-1a2b3c4d5e6f',
    version: 3,
    encryption: { mode: 'plaintext' },
    account: { userEmail: 'admin@example.com', accountServer: WK_ACCOUNT_DEFAULT_ORIGIN },
    defaults: { language: 'en', universalUser: 'rediacc', datastoreSize: '95%' },
    infra: { certEmail: 'ops@example.com', cfDnsZoneId: 'zone-1234' },
    // Host-local sections, present to PROVE they neither travel nor commit.
    remote: {
      apiUrl: WK_ACCOUNT_DEFAULT_ORIGIN,
      storeId: '3f2a1b0c-9d8e-4f7a-8b6c-5d4e3f2a1b0c',
      configId: '4a3b2c1d-0e9f-4a8b-9c7d-6e5f4a3b2c1d',
      teamId: '5b4c3d2e-1f0a-4b9c-8d7e-7f6a5b4c3d2e',
      storageKeyId: 'key-1',
    },
    renetPath: '/opt/bin/renet',
    preview: {
      name: 'pv-amber-river-stone',
      host: WK_PREVIEW_SAMPLE_ORIGIN,
      enteredAt: '2026-11-22T15:30:00.000Z',
      channel: 'pv-amber-river-stone',
      formatChange: { formats: ['vault'], reason: 'vault schema 4' },
      previous: { cliVersion: '0.9.4', cliSha256: 'a'.repeat(64), updateChannel: 'stable' },
      touched: {
        vm1: {
          slot: '/usr/lib/rediacc/renet/0.9.4',
          version: '0.9.4',
          sha256: 'b'.repeat(64),
          touchedAt: '2026-11-22T15:31:00.000Z',
        },
      },
    },
    state: { datastores: { ds1: { mounted: true } } },
    leftCopies: {
      temporaryForks: {
        '8d9e0f1a-3b4c-4d5e-9f60-2b3c4d5e6f70': {
          machine: 'm1',
          datastore: WK_DATASTORE_PATH,
          since: '2026-12-31T00:00:00.000Z',
        },
      },
    },
    access: {
      sourceRanges: { ipv4: ['104.28.0.0/16'], ipv6: ['2a09:bac0::/29'] },
      keys: {
        probe: {
          publicKey:
            'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f fixture',
          machines: { m1: true },
        },
      },
    },
    console: {
      recipes: {
        'fork-up': {
          description: 'Fork a repo and start it',
          body: '$repo = required "Repository"\nrdc repo fork $repo --tag t1',
          updatedAt: '2026-11-24T18:00:00.000Z',
        },
      },
    },
    ai: {
      providers: {
        main: {
          format: 'anthropic-messages',
          baseURL: WK_ANTHROPIC_API_BASE,
          key: 'sk-ant-fixture',
          authScheme: 'x-api-key',
          model: 'claude-sonnet-4-5',
          capabilities: { tools: true, streaming: true, parallelToolCalls: true, vision: false },
        },
      },
      default: 'main',
    },
    credentials: { ssh: { privateKey: 'PRIV' } },
    resources: {
      machines: { m1: { ip: '10.0.0.1', user: 'root' } },
      datastores: {
        ds1: { backend: { kind: 'local', machine: 'm1', path: '/mnt/pool' }, size: '50G' },
        ds2: {
          backend: { kind: 'rbd', pool: 'rbd-pool', image: 'img-1' },
          cluster: 'c1',
          parent: { datastore: 'ds1', snapshot: 'snap-1' },
        },
      },
      repositories: {
        shop: {
          grand: 'base',
          placement: { machine: 'm1' },
          tags: {
            base: {
              repositoryGuid: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
              credential: 'repo-cred',
              sshPrivateKey: 'repo-ssh-priv',
              secrets: {},
            },
          },
        },
      },
      deletedRepositories: [
        {
          name: 'retired',
          tag: 'base',
          deletedAt: '2026-07-01T00:00:00Z',
          repositoryGuid: '1a2b3c4d-5e6f-4a8b-9c0d-e1f2a3b4c5d6',
          credential: 'archived-cred',
          sshPrivateKey: 'archived-ssh-priv',
          sshPublicKey: 'archived-ssh-pub',
          immutable: true,
        },
      ],
      backupStrategies: {
        nightly: {
          destinations: [
            {
              kind: 'hosted-service',
              name: 'offsite',
              target: 'offsite-r2',
              enabled: true,
            },
          ],
          schedule: '0 3 * * *',
          mode: 'cold',
          enabled: true,
          bandwidthLimit: '10M',
          include: ['shop'],
          exclude: ['shop:scratch'],
        },
      },
      cloudProviders: { cp1: { apiToken: 'provider-secret', sshUser: 'ubuntu' } },
      clusters: {
        c1: {
          provider: 'kvm',
          network: { primitive: 'vlan', cidr: '10.42.0.0/16', mtu: 1400 },
          pools: [
            {
              name: 'workers',
              role: 'hyperconverged',
              count: 3,
              size: '8G',
              disks: [{ purpose: 'osd', size: '100G', count: 2 }],
              labels: { tier: 'std' },
            },
          ],
          kubernetes: { distro: 'k3s', version: 'v1.30' },
          registry: { enabled: true, upstreams: ['docker.io'] },
          ceph: { pool: 'rbd-pool' },
          controlNode: 'm1',
          kvm: { netName: 'rdnet', netBase: '10.77.0.0', controlId: 1, dockerRegistry: 'reg:5000' },
        },
      },
    },
  };
}

async function pushPullRoundTrip(config: RdcConfig): Promise<RdcConfig> {
  const cek = await generateCek();
  const sdkDerived = await generateAesKey();
  const payload = await buildConfigPushPayload(config, {
    storeId: STORE_ID,
    version: config.version + 1,
    sdkEpoch: 42,
    sdkDerived,
    cek,
    cekGeneration: 1,
  });
  // Real crypto both ways — the wire shape is exactly what a pull hands back.
  const decrypted = await decryptConfigPullPayload(payload, {
    cek,
    sdkDerived,
    binding: readerBinding(payload),
  });
  return fullConfigToRdcConfig(decrypted);
}

describe('resource families round trip', () => {
  it('refuses a config carrying the removed resources.storages, naming the field', () => {
    const config = allFamiliesConfig();
    (config.resources as Record<string, unknown>).storages = {
      s1: { provider: 's3', vaultContent: {} },
    };
    const result = RdcConfigSchema.safeParse(config);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain('resources.storages was removed');
  });

  it('fixture is schema-valid and populates every family and top-level section', () => {
    const config = allFamiliesConfig();
    expect(() => RdcConfigSchema.parse(config)).not.toThrow();

    // If this fails, a NEW family was added to ResourcesSchema: populate it in this fixture AND carry it in toFullConfig / fullConfigToRdcConfig / SENSITIVE_FIELDS, or it will be silently dropped by config sync.
    const missing = resourceFamilyKeys().filter(
      (key) => (config.resources as Record<string, unknown>)[key] === undefined
    );
    expect(
      missing,
      `fixture must populate every schema family; missing: ${missing.join(', ')}`
    ).toEqual([]);

    const localFileOnly: readonly string[] = LOCAL_FILE_ONLY_SECTIONS;
    const missingSections = Object.keys(RdcConfigSchema.shape).filter(
      (key) =>
        !localFileOnly.includes(key) && (config as Record<string, unknown>)[key] === undefined
    );
    expect(
      missingSections,
      `fixture must populate every top-level section; missing: ${missingSections.join(', ')}`
    ).toEqual([]);
  });

  it('every top-level section is classified envelope, carried, host-local, or local-file only', () => {
    const classified = [
      ...ENVELOPE_SECTIONS,
      ...CARRIED_SECTIONS,
      ...HOST_LOCAL_SECTIONS,
      ...LOCAL_FILE_ONLY_SECTIONS,
    ];
    // If this fails, a NEW top-level section was added to RdcConfigSchema: decide whether it syncs (add to CARRIED_SECTIONS + SENSITIVE_FIELDS + both projections) or stays host-local (add to HOST_LOCAL_SECTIONS and make sure none of its leaves are committed in sensitivity.ts).
    expect(
      [...Object.keys(RdcConfigSchema.shape)].sort((a, b) => Number(a > b) - Number(a < b))
    ).toEqual([...classified].sort((a, b) => Number(a > b) - Number(a < b)));
  });

  it('every family survives push → pull field-by-field', async () => {
    const original = allFamiliesConfig();
    const rebuilt = await pushPullRoundTrip(original);

    for (const key of resourceFamilyKeys()) {
      expect(
        (rebuilt.resources as Record<string, unknown>)[key],
        `resources.${key} was dropped or mutated by the push/pull round trip`
      ).toEqual((original.resources as Record<string, unknown>)[key]);
    }
  });

  it('carried top-level sections survive; device-local sections stay home', async () => {
    const original = allFamiliesConfig();
    const rebuilt = await pushPullRoundTrip(original);

    // Everything in `account` but the device's login (DEVICE_LOCAL_POINTERS).
    const syncedAccount: Record<string, unknown> = { ...(original.account ?? {}) };
    delete syncedAccount.accountServer;
    delete syncedAccount.e2ePublicKey;
    expect(rebuilt.account).toEqual(syncedAccount);
    expect(rebuilt.account?.accountServer).toBeUndefined();
    expect(rebuilt.defaults).toEqual(original.defaults);
    expect(rebuilt.infra).toEqual(original.infra);
    expect(rebuilt.access).toEqual(original.access);
    expect(rebuilt.console).toEqual(original.console);
    expect(rebuilt.ai).toEqual(original.ai);
    // Runtime state is shared by every device of a store (T17): networkIds above all.
    expect(rebuilt.state).toEqual(original.state);

    // Device-local sections must NOT be resurrected from the blob: a pulled config must never overwrite this device's store pointer or at-rest settings with another device's.
    expect(rebuilt.remote).toBeUndefined();
    expect(rebuilt.renetPath).toBeUndefined();
    expect(rebuilt.preview).toBeUndefined();
    expect(rebuilt.encryption).toEqual({ mode: 'plaintext' });
  });

  it('a re-push after pull commits exactly the pointer set the server stored', async () => {
    // THE anti-downgrade property that broke: the editor re-pushes the rebuilt config, so pathsToCommit(rebuilt) is what the next push commits. Any committed-but-not-carried section makes this set smaller than the original's and the server rejects the push as a conflict.
    const original = allFamiliesConfig();
    const before = pathsToCommit(original);
    const after = pathsToCommit(await pushPullRoundTrip(original));
    expect(after).toEqual(before);

    // The addendum case, pinned explicitly.
    expect(before).toContain('/account/userEmail');
    expect(before).toContain('/defaults/universalUser');
    expect(before).toContain('/infra/certEmail');
    // Host-local sections contribute NO committed pointers even when present.
    const hostLocal = before.filter(
      (p) =>
        p.startsWith('/remote/') ||
        p.startsWith('/state/') ||
        p.startsWith('/preview/') ||
        p === '/renetPath'
    );
    expect(hostLocal).toEqual([]);
  });
});

describe('datastore fork keys', () => {
  // `datastore fork` records the fork as a FLAT `name:tag` entry with a `parent` backref (mirroring renet's machine-side registry key), so the datastores record key must admit the colon that repository family keys deliberately forbid. Regression: the drill's `drill-ds:remeter` entry made every subsequent config load fail with "Invalid key in record".
  it('accepts a name:tag datastores key in resources and state', () => {
    const config = allFamiliesConfig();
    const resources = config.resources as { datastores: Record<string, unknown> };
    resources.datastores['ds1:exp'] = {
      backend: { kind: 'rbd', pool: 'rbd-pool', image: 'img-1' },
      parent: { datastore: 'ds1', snapshot: 'snap-1' },
    };
    (config.state as { datastores: Record<string, unknown> }).datastores['ds1:exp'] = {
      attachedTo: 'm1',
      writes: 'local',
    };
    expect(() => RdcConfigSchema.parse(config)).not.toThrow();
  });

  it('still rejects malformed datastore keys', () => {
    for (const bad of ['ds1:', ':exp', 'ds1:exp:more', 'Ds1:exp', 'ds1:Exp']) {
      const config = allFamiliesConfig();
      (config.resources as { datastores: Record<string, unknown> }).datastores[bad] = {
        backend: { kind: 'local', machine: 'm1', path: '/mnt/pool' },
      };
      expect(RdcConfigSchema.safeParse(config).success, `key ${JSON.stringify(bad)}`).toBe(false);
    }
  });
});
