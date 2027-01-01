/**
 * A config store for the `--proxy` slicer's tests: one config, its content key wrapped under the
 * CEK as config storage holds it, and pushes refused on a stale version (compare-and-swap).
 */

import { wrapConfigKey } from '@rediacc/shared/config-crypto';
import {
  type RdcConfig,
  type StoredConfigKeyWrap,
  storedLeavesOf,
  toFullConfig,
} from '@rediacc/shared/config-schema';
import type { SlicePushResult, SliceStore } from '../proxy-slice.js';

export const STORE = 'store-p';
export const CONFIG = '00000000-0000-4000-8000-0000000000c1';
export const ORG_CONFIG = '00000000-0000-4000-8000-0000000000c0';
export const GENERATION = 2;
export const KEY_VERSION = 1;

export const doc = {
  schemaVersion: 3,
  id: CONFIG,
  version: 4,
  credentials: { ssh: { privateKey: 'PRIVATE' } },
  resources: {
    machines: {
      prod: { ip: '10.0.0.1', user: 'rediacc', port: 22 },
      dev: { ip: '10.0.0.2', user: 'rediacc', port: 22 },
    },
    repositories: {},
  },
} as unknown as RdcConfig;

export const REPO_UP = { pathKey: 'repo up', params: {}, positionals: { ref: 'mail@prod' } };

export interface FakeStore extends SliceStore {
  doc: RdcConfig;
  version: number;
  pushes: { version: number; config: RdcConfig }[];
  /** Pushes another device lands just before each of the next n pushes. */
  raceNext: number;
  failPush?: string;
  /** The earlier versions the store still keeps. */
  earlier: Map<number, RdcConfig>;
}

export async function fakeStore(
  cek: CryptoKey,
  contentKey: CryptoKey,
  teamId: string | null = null
) {
  const binding = { storeId: STORE, configId: CONFIG, teamId };
  const wrap: StoredConfigKeyWrap = {
    wrappedConfigKey: await wrapConfigKey(contentKey, cek, {
      ...binding,
      configKeyVersion: KEY_VERSION,
      cekGeneration: GENERATION,
    }),
    configKeyVersion: KEY_VERSION,
    cekGeneration: GENERATION,
  };
  const store: FakeStore = {
    ...binding,
    doc: structuredClone(doc),
    version: 4,
    pushes: [],
    raceNext: 0,
    earlier: new Map([[4, structuredClone(doc)]]),
    pullVersion(version) {
      const kept = version === store.version ? store.doc : store.earlier.get(version);
      return kept
        ? Promise.resolve(structuredClone(kept))
        : Promise.reject(new Error(`no version ${version}`));
    },
    pull() {
      return Promise.resolve({
        config: structuredClone(store.doc),
        version: store.version,
        leaves: storedLeavesOf(toFullConfig(store.doc, { version: store.version, sdkEpoch: 1 })),
        wrap,
        cekGeneration: GENERATION,
      });
    },
    orgConfigId: () => Promise.resolve(ORG_CONFIG),
    push(config, currentVersion): Promise<SlicePushResult> {
      if (store.failPush) {
        return Promise.resolve({ ok: false, conflict: 'other', message: store.failPush });
      }
      if (store.raceNext > 0) {
        store.raceNext -= 1;
        store.version += 1;
      }
      if (currentVersion !== store.version) {
        return Promise.resolve({ ok: false, conflict: 'version', message: 'version conflict' });
      }
      store.earlier.set(store.version, store.doc);
      store.version += 1;
      store.doc = config;
      store.pushes.push({ version: store.version, config });
      return Promise.resolve({ ok: true, version: store.version });
    },
  };
  return store;
}

/** A run's write intents for `store`'s config, cut at version 4. */
export function intentsFor(
  store: SliceStore,
  intents: unknown[],
  over: Record<string, unknown> = {}
): unknown {
  return {
    v: 2,
    storeId: store.storeId,
    configId: store.configId,
    teamId: store.teamId,
    baseVersion: 4,
    base: 'read',
    intents,
    ...over,
  };
}

/** Another device writes: the next version, with `repositories` as the new ones. */
export function writeMeanwhile(store: FakeStore, repositories: Record<string, unknown>): void {
  store.earlier.set(store.version, structuredClone(store.doc));
  store.version += 1;
  store.doc = {
    ...store.doc,
    version: store.version,
    resources: { ...store.doc.resources, repositories },
  } as RdcConfig;
}
