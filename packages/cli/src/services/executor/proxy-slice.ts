/**
 * The config slice of one `--proxy` run (PLAN-config-unlock-security Design E4).
 *
 * A container executor granted with a v3 grant holds no key at all (shared handoff.ts
 * `execChannelGrantEncrypt`). Each sealed request that reads the config therefore carries the slice
 * of its run beside it: the leaf keys of the leaves the command reads, cut from the content key of
 * the config this CLI holds in config storage, the policy keys of its records, the version they were
 * cut from and an expiry a few minutes out. The CEK and the content key never leave this process.
 *
 * A run on a slice writes only its own copy, and its change comes back as write intents. They are
 * checked against the slice that was cut (shared config-slices `checkWriteIntents`), applied to the
 * newest copy pulled here and pushed with compare-and-swap, a version conflict replayed on a fresh
 * pull. This mirrors the browser (private/account/web/src/api/config-session.ts `cutRunSlice` and
 * `applyRunIntents`).
 */

import { configStepKey, type StepKey } from '@rediacc/shared/advisory';
import { getCommand } from '@rediacc/shared/cli-contract';
import {
  cutSliceKeys,
  derivePolicyKey,
  deriveRunResultScopeKey,
  deriveRunTailScopeKey,
  exportAesKey,
  RUN_SLICE_TTL_MS,
  type RunResultKeyGrant,
  type RunSlice,
  type RunTailKeyGrant,
  runResultKeyGrant,
  runSlicePolicyKey,
  runSliceStepKey,
  runTailKeyGrant,
  runTailScopeOf,
  unwrapConfigKey,
} from '@rediacc/shared/config-crypto';
import {
  leavesAsStored,
  type RdcConfig,
  type StoredConfigKeyWrap,
} from '@rediacc/shared/config-schema';
import {
  checkWriteIntents,
  cuttableLeaves,
  documentFromSections,
  mergeWriteIntents,
  parseWriteIntents,
  type ReadSettings,
  resolveSlice,
  type SliceRequest,
  settingsAfterSave,
  settingsReadBy,
  type WriteIntent,
  type WriteIntents,
  wireSections,
} from '@rediacc/shared/config-slices';

/** How many times a version conflict is replayed on a fresh pull before the save gives up. */
export const INTENT_CONFLICT_REPLAYS = 3;

/** The config a slice is cut from, as config storage addresses it. */
export interface SliceTarget {
  storeId: string;
  configId: string;
  teamId: string | null;
}

/** One pull of the slice's config: the document, its version and its content-key wrap. */
export interface PulledSliceConfig {
  config: RdcConfig;
  version: number;
  /** The leaves the stored blob holds (shared `storedLeavesOf`). */
  leaves: readonly string[];
  /** The content-key wrap of the pulled envelope; absent for an envelope that carries none. */
  wrap: StoredConfigKeyWrap | undefined;
  /** The store's CEK generation this device's CEK belongs to, when known. */
  cekGeneration: number | undefined;
}

/** The answer to a compare-and-swap push. */
export type SlicePushResult =
  { ok: true; version: number } | { ok: false; conflict: 'version' | 'other'; message: string };

/** The config storage a slicer reads and writes: one config, pulled fresh on each call. */
export interface SliceStore extends SliceTarget {
  pull(): Promise<PulledSliceConfig>;
  /** One earlier version of the config, as the store keeps it. */
  pullVersion(version: number): Promise<RdcConfig>;
  /** The org-level config of the store, whose policy record a team config's run also reads. */
  orgConfigId(): Promise<string | undefined>;
  /** Push `config` as `currentVersion + 1`; the server refuses it when another push came first. */
  push(config: RdcConfig, currentVersion: number, base: RdcConfig): Promise<SlicePushResult>;
}

/** A cut slice, and what its intents are checked against. */
export interface ProxySliceHandle extends SliceTarget {
  slice: RunSlice;
  /** Every pointer the run was resolved to: the leaves cut and the resources named absent. */
  pointers: ReadonlySet<string>;
  /** The document's wire sections when the slice was cut. */
  cut: Record<string, unknown>;
  /** What each of its saves left the run with, by the version it made (shared `settingsReadBy`). */
  saves: Map<number, Record<string, unknown>>;
  /** The store's CEK generation the slice was cut under; the run result key is derived at it. */
  cekGeneration?: number;
}

/** The outcome of saving a run's write intents. */
export type IntentsSaved =
  | {
      ok: true;
      version: number;
      /** The apps that changed meanwhile, whose notes were left out. */
      leftOut?: string[];
    }
  | { ok: false; message: string };

export interface ProxySlicer {
  /** Cut the slice of one request from the newest copy of the config. */
  cut(request: SliceRequest, cek: CryptoKey): Promise<ProxySliceHandle>;
  /** Check, apply and push the write intents a run on `handle` came back with. */
  apply(handle: ProxySliceHandle, raw: unknown): Promise<IntentsSaved>;
}

/** The run tail scope key of `runId`, derived here from the CEK, as a sealed request carries it. */
export async function runTailKeyFor(
  cek: CryptoKey,
  orgId: string,
  runId: string
): Promise<RunTailKeyGrant> {
  const scope = runTailScopeOf(runId);
  const raw = await exportAesKey(cek);
  let key: Uint8Array | undefined;
  try {
    key = await deriveRunTailScopeKey(raw, orgId, scope);
    return runTailKeyGrant(scope, key);
  } finally {
    raw.fill(0);
    key?.fill(0);
  }
}

/** The run result scope key of `runId` at CEK generation `cekGeneration`, derived here from the CEK, as a sealed request carries it. */
export async function runResultKeyFor(
  cek: CryptoKey,
  orgId: string,
  runId: string,
  cekGeneration: number
): Promise<RunResultKeyGrant> {
  const scope = runTailScopeOf(runId);
  const raw = await exportAesKey(cek);
  let key: Uint8Array | undefined;
  try {
    key = await deriveRunResultScopeKey(raw, orgId, scope);
    return runResultKeyGrant(scope, key, cekGeneration);
  } finally {
    raw.fill(0);
    key?.fill(0);
  }
}

/** Whether intents are for the config a slice was cut from. */
function sameTarget(intents: WriteIntents, target: SliceTarget): boolean {
  return (
    intents.storeId === target.storeId &&
    intents.configId === target.configId &&
    (intents.teamId ?? null) === target.teamId
  );
}

/** A slicer over one config of config storage. */
export function createProxySlicer(
  store: SliceStore,
  options: { now?: () => number; ttlMs?: number } = {}
): ProxySlicer {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? RUN_SLICE_TTL_MS;
  const target: SliceTarget = {
    storeId: store.storeId,
    configId: store.configId,
    teamId: store.teamId,
  };

  async function policyKeys(cek: CryptoKey, cekGeneration: number) {
    const orgConfigId = target.teamId === null ? undefined : await store.orgConfigId();
    const pointers = [
      { configId: target.configId, teamId: target.teamId, cekGeneration },
      ...(orgConfigId ? [{ configId: orgConfigId, teamId: null, cekGeneration }] : []),
    ];
    return Promise.all(
      pointers.map(async (pointer) =>
        runSlicePolicyKey(
          pointer,
          await derivePolicyKey(cek, { storeId: target.storeId, ...pointer })
        )
      )
    );
  }

  /** Merge `intents` into the newest copy and push it, replaying a version conflict on a fresh pull. */
  async function pushOnNewest(
    intents: readonly WriteIntent[],
    read: ReadSettings
  ): Promise<IntentsSaved> {
    for (let replay = 0; ; replay++) {
      const current = await store.pull();
      const { sections, leftOut } = mergeWriteIntents(
        wireSections(current.config),
        intents,
        read.sections
      );
      const next = documentFromSections(sections, {
        id: current.config.id,
        version: current.version,
      });
      const pushed = await store.push(next, current.version, current.config);
      if (pushed.ok) {
        return { ok: true, version: pushed.version, ...(leftOut.length > 0 && { leftOut }) };
      }
      if (pushed.conflict !== 'version' || replay === INTENT_CONFLICT_REPLAYS) {
        return { ok: false, message: pushed.message };
      }
    }
  }

  return {
    async cut(request, cek) {
      const entry = getCommand(request.pathKey);
      if (!entry) throw new Error(`"rdc ${request.pathKey}" is not in the contract.`);
      const pulled = await store.pull();
      const { wrap, contentKey } = await unwrapPulledKey(target, pulled, cek);
      const cut = wireSections(pulled.config);
      const pointers = resolveSlice(entry, request, cut).pointers;
      // A named resource the document does not hold is named absent, never cut: the executor refuses
      // a slice leaf the blob lacks, so an empty section is never cut (shared `cuttableLeaves`).
      const { leaves, absent } = cuttableLeaves(pointers, cut);
      const slice = await cutSliceKeys(
        contentKey,
        { ...target, configKeyVersion: wrap.configKeyVersion },
        leavesAsStored(leaves, pulled.leaves)
      );
      const generation = pulled.cekGeneration ?? wrap.cekGeneration;
      const policy = await policyKeys(cek, generation);
      return {
        ...target,
        slice: {
          v: 1,
          slice,
          baseVersion: pulled.version,
          policy,
          expiresAt: now() + ttlMs,
          ...(absent.length > 0 ? { absent } : {}),
          // AP17: the executor recomputes the run's keyed step digest under the key of the config it was cut from.
          stepKey: runSliceStepKey(
            await configStepKey(contentKey, {
              configId: target.configId,
              configKeyVersion: wrap.configKeyVersion,
            })
          ),
        },
        pointers: new Set(pointers),
        cut,
        saves: new Map(),
        cekGeneration: generation,
      };
    },

    async apply(handle, raw) {
      try {
        const intents = parseWriteIntents(raw);
        if (!sameTarget(intents, handle)) {
          return {
            ok: false,
            message: 'The executor returned a config change for another config.',
          };
        }
        checkWriteIntents(intents.intents, handle.pointers, handle.cut);
        const cut = { version: handle.slice.baseVersion, sections: handle.cut };
        const known = { cut, saves: handle.saves };
        const read = await settingsReadBy(intents, known, async (version) =>
          wireSections(await store.pullVersion(version))
        );
        const saved = await pushOnNewest(intents.intents, read);
        if (saved.ok) handle.saves.set(saved.version, settingsAfterSave(read, intents.intents));
        return saved;
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }
    },
  };
}

/** The content key of a pulled config, unwrapped under the CEK at the version and generation its wrap names. */
async function unwrapPulledKey(
  target: SliceTarget,
  pulled: PulledSliceConfig,
  cek: CryptoKey
): Promise<{ wrap: StoredConfigKeyWrap; contentKey: CryptoKey }> {
  const wrap = pulled.wrap;
  if (!wrap) {
    throw new Error(
      `Config ${target.configId} carries no content-key wrap, so no slice can be cut from it for the executor. Push the config once from this device, then retry.`
    );
  }
  const contentKey = await unwrapConfigKey(wrap.wrappedConfigKey, cek, {
    storeId: target.storeId,
    configId: target.configId,
    teamId: target.teamId,
    configKeyVersion: wrap.configKeyVersion,
    cekGeneration: wrap.cekGeneration,
  });
  return { wrap, contentKey };
}

/**
 * The step key of the config this CLI holds (PLAN-cli-approval-tap AP17): HKDF of its content key under the fixed
 * label, at the content-key version of the newest copy, so a rotation names a new version and a new key. Nothing
 * new is stored and the key never leaves this process.
 */
export async function sliceStepKey(store: SliceStore, cek: CryptoKey): Promise<StepKey> {
  const { wrap, contentKey } = await unwrapPulledKey(store, await store.pull(), cek);
  return configStepKey(contentKey, {
    configId: store.configId,
    configKeyVersion: wrap.configKeyVersion,
  });
}

/**
 * A slicer whose store is opened on first use, so a run at a daemon, which never cuts a slice,
 * never reads config storage. A failed open is not remembered: the next use opens again.
 */
export function lazyProxySlicer(open: () => Promise<SliceStore>): ProxySlicer {
  let slicer: Promise<ProxySlicer> | undefined;
  const opened = (): Promise<ProxySlicer> => {
    if (!slicer) {
      const pending = open().then((store) => createProxySlicer(store));
      slicer = pending;
      pending.catch(() => {
        if (slicer === pending) slicer = undefined;
      });
    }
    return slicer;
  };
  return {
    async cut(request, cek) {
      return (await opened()).cut(request, cek);
    },
    async apply(handle, raw) {
      try {
        return await (await opened()).apply(handle, raw);
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }
    },
  };
}
