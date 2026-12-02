/**
 * The slice of one run (PLAN-config-unlock-security Design E4): what an interactive client seals
 * beside a command it sends a hosted executor, in place of letting the executor open the config.
 *
 * It carries the leaf keys of the leaves the command reads (leaf-keys.ts `SliceKeys`), the config
 * version they were cut from (the base its write intents apply to), the policy keys the executor
 * opens the config's policy records with (policy-record.ts, one per pointer: the config's own and
 * the org-level config's), and an expiry a few minutes out. It rides inside the sealed request
 * frame (exec-transport.ts `SealedRequestPayload.slice`), so the account Worker between the two
 * never reads it.
 *
 * The executor pulls the blob with its own config token and opens exactly these leaves; it never
 * holds the CEK or the content key for the run, and it returns the run's config changes as write
 * intents instead of pushing (config-slices/write-intents.ts).
 */

import { exportAesKey, fromBase64, importAesKey, toBase64 } from './aes.js';
import { parseSliceKeys, type SliceKeys } from './leaf-keys.js';
import type { PolicyKey } from './policy-record.js';

/** How long a run slice is honoured after it is cut, by default. */
export const RUN_SLICE_TTL_MS = 5 * 60_000;

/** One policy key of a run slice: the pointer and generation it opens, and its raw bytes. */
export interface RunSlicePolicyKey {
  configId: string;
  teamId: string | null;
  cekGeneration: number;
  /** base64 of the 32 key bytes. */
  key: string;
}

export interface RunSlice {
  v: 1;
  slice: SliceKeys;
  /** The config version the slice was cut from. */
  baseVersion: number;
  policy: RunSlicePolicyKey[];
  /** Epoch milliseconds after which the executor refuses the slice. */
  expiresAt: number;
}

/** A run slice past its expiry, or one that does not parse. */
export class RunSliceError extends Error {
  constructor(
    message: string,
    readonly code: 'RUN_SLICE_MALFORMED' | 'RUN_SLICE_EXPIRED'
  ) {
    super(message);
    this.name = 'RunSliceError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The wire form of a policy key (its bytes read once, here). */
export async function runSlicePolicyKey(
  pointer: { configId: string; teamId: string | null; cekGeneration: number },
  policyKey: PolicyKey
): Promise<RunSlicePolicyKey> {
  const raw = await exportAesKey(policyKey.key);
  try {
    return { ...pointer, key: toBase64(raw) };
  } finally {
    raw.fill(0);
  }
}

/** A policy key of a run slice, imported for `decryptPolicyRecord`. */
export async function importRunSlicePolicyKey(entry: RunSlicePolicyKey): Promise<PolicyKey> {
  const raw = fromBase64(entry.key);
  try {
    return { kind: 'policy-key', key: await importAesKey(raw) };
  } finally {
    raw.fill(0);
  }
}

function parsePolicyEntry(raw: unknown): RunSlicePolicyKey {
  const ok =
    isPlainObject(raw) &&
    typeof raw.configId === 'string' &&
    (raw.teamId === null || typeof raw.teamId === 'string') &&
    typeof raw.cekGeneration === 'number' &&
    Number.isInteger(raw.cekGeneration) &&
    typeof raw.key === 'string' &&
    fromBase64(raw.key).byteLength === 32;
  if (!ok) {
    throw new RunSliceError('A run slice policy key is malformed.', 'RUN_SLICE_MALFORMED');
  }
  const { configId, teamId, cekGeneration, key } = raw as unknown as RunSlicePolicyKey;
  return { configId, teamId, cekGeneration, key };
}

/** Parse a run slice from JSON input; RUN_SLICE_MALFORMED when it does not parse. */
export function parseRunSlice(raw: unknown): RunSlice {
  if (!isPlainObject(raw) || raw.v !== 1) {
    throw new RunSliceError('A run slice must be a v1 object.', 'RUN_SLICE_MALFORMED');
  }
  const { slice, baseVersion, policy, expiresAt } = raw;
  const numbers =
    typeof baseVersion === 'number' &&
    Number.isInteger(baseVersion) &&
    typeof expiresAt === 'number' &&
    Number.isFinite(expiresAt);
  if (!numbers || !Array.isArray(policy)) {
    throw new RunSliceError(
      'A run slice names its base version, its policy keys and its expiry.',
      'RUN_SLICE_MALFORMED'
    );
  }
  let parsedSlice: SliceKeys;
  try {
    parsedSlice = parseSliceKeys(slice);
  } catch (error) {
    throw new RunSliceError(
      `A run slice carries a malformed slice: ${(error as Error).message}`,
      'RUN_SLICE_MALFORMED'
    );
  }
  return {
    v: 1,
    slice: parsedSlice,
    baseVersion: baseVersion as number,
    policy: (policy as unknown[]).map(parsePolicyEntry),
    expiresAt: expiresAt as number,
  };
}

/** Refuse a run slice past its expiry. */
export function assertRunSliceLive(slice: RunSlice, now: number): void {
  if (now > slice.expiresAt) {
    throw new RunSliceError(
      'The config slice of this run has expired. Run the command again.',
      'RUN_SLICE_EXPIRED'
    );
  }
}
