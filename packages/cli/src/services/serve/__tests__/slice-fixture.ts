/**
 * The client half of a run slice, cut from a fake config store the way the browser cuts one
 * (PLAN-config-unlock-security E8): the command's leaves resolved against the document, their leaf
 * keys from the config's content key (a named resource the document lacks named absent), and the
 * policy key of the config's own records.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import {
  type ConfigEnvelope,
  cutSliceKeys,
  derivePolicyKey,
  RUN_SLICE_TTL_MS,
  type RunSlice,
  runSlicePolicyKey,
  unwrapEnvelopeConfigKey,
} from '@rediacc/shared/config-crypto';
import { cuttableLeaves, resolveSlice, wireSections } from '@rediacc/shared/config-slices';
import {
  CONFIG_ID,
  FAKE_CEK_GENERATION,
  type FakeConfigStore,
  STORE_ID,
} from './writeback-harness.js';

export interface RunRequest {
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
}

const BINDING = { storeId: STORE_ID, configId: CONFIG_ID, teamId: null };

/** The slice of `run` over the store's current document, or of `pointers` when given. */
export async function cutRunSlice(
  store: FakeConfigStore,
  run: RunRequest,
  options: { pointers?: string[]; expiresAt?: number } = {}
): Promise<RunSlice> {
  const entry = getCommand(run.pathKey);
  if (!entry) throw new Error(`${run.pathKey} is not in the contract`);
  const document = await store.current();
  const sections = wireSections(document);
  const resolved = options.pointers ?? resolveSlice(entry, run, sections).pointers;
  // A named resource the document does not hold is named absent and an empty section never
  // cut (shared `cuttableLeaves`).
  const { leaves: pointers, absent } = cuttableLeaves(resolved, sections);
  const envelope = store.storedEnvelope() as unknown as ConfigEnvelope;
  const contentKey = await unwrapEnvelopeConfigKey(envelope, store.cek, BINDING);
  const slice = await cutSliceKeys(
    contentKey,
    { ...BINDING, configKeyVersion: envelope.configKeyVersion as number },
    pointers
  );
  const pointer = { configId: CONFIG_ID, teamId: null, cekGeneration: FAKE_CEK_GENERATION };
  const policyKey = await derivePolicyKey(store.cek, { storeId: STORE_ID, ...pointer });
  return {
    v: 1,
    slice,
    baseVersion: store.version(),
    policy: [await runSlicePolicyKey(pointer, policyKey)],
    expiresAt: options.expiresAt ?? Date.now() + RUN_SLICE_TTL_MS,
    ...(absent.length > 0 ? { absent } : {}),
  };
}
