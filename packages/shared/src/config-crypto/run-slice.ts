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

import type { StepKey } from '../advisory/step-digest.js';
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
  /** The newest version of the record that whoever cut the slice has read; the run accepts no older one, and not none. */
  version?: number;
}

/**
 * The step key of a run slice (PLAN-cli-approval-tap AP17): the fingerprint key of the config the slice was cut from
 * at the content-key version it was cut at, so the executor recomputes a run's keyed step digest from the request it
 * opens. It rides sealed beside the run like the leaf keys; the account server never reads it.
 */
export interface RunSliceStepKey {
  configId: string;
  configKeyVersion: number;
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
  /**
   * The pointers the request names that the document the slice was cut from does not hold. Their
   * keys are not cut (a slice key whose leaf the blob lacks fails the integrity check, which is what
   * catches a server dropping a leaf), so the client says they are absent: the executor counts them
   * as carried, the command reports them missing in its own words, and a run creating one writes
   * inside its slice. Absent when the request names nothing absent.
   */
  absent?: string[];
  /** The step key of the config the slice was cut from (AP17); the executor checks a run's step digest under it. */
  stepKey?: RunSliceStepKey;
}

/** The wire form of a step key. */
export function runSliceStepKey(stepKey: StepKey): RunSliceStepKey {
  return {
    configId: stepKey.configId,
    configKeyVersion: stepKey.configKeyVersion,
    key: toBase64(stepKey.key),
  };
}

/**
 * The step key a run slice carries, or RUN_SLICE_MALFORMED when it carries none: a run whose step digest must be
 * checked fails closed without it.
 */
export function stepKeyOfSlice(slice: RunSlice | undefined): StepKey {
  const carried = slice?.stepKey;
  if (!carried) {
    throw new RunSliceError(
      'The config slice of this run carries no step key, so its step digest cannot be checked.',
      'RUN_SLICE_MALFORMED'
    );
  }
  return {
    configId: carried.configId,
    configKeyVersion: carried.configKeyVersion,
    key: fromBase64(carried.key),
  };
}

/** Split a resolved slice's pointers into the leaves the document holds and those it does not. */
export function splitAbsent(
  pointers: Iterable<string>,
  present: Iterable<string>
): { leaves: string[]; absent: string[] } {
  const held = new Set(present);
  const leaves: string[] = [];
  const absent: string[] = [];
  for (const pointer of pointers) (held.has(pointer) ? leaves : absent).push(pointer);
  return { leaves, absent };
}

/** Every pointer a run slice counts as carried: its leaves and the pointers it names absent. */
export function runSlicePointers(slice: RunSlice): Set<string> {
  return new Set([...slice.slice.leaves.map((leaf) => leaf.pointer), ...(slice.absent ?? [])]);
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
  pointer: Omit<RunSlicePolicyKey, 'key'>,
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
    (raw.version === undefined || (Number.isSafeInteger(raw.version) && Number(raw.version) > 0)) &&
    typeof raw.key === 'string' &&
    fromBase64(raw.key).byteLength === 32;
  if (!ok) {
    throw new RunSliceError('A run slice policy key is malformed.', 'RUN_SLICE_MALFORMED');
  }
  const { configId, teamId, cekGeneration, key, version } = raw as unknown as RunSlicePolicyKey;
  return { configId, teamId, cekGeneration, key, ...(version === undefined ? {} : { version }) };
}

function parseStepKey(raw: unknown): RunSliceStepKey {
  const ok =
    isPlainObject(raw) &&
    typeof raw.configId === 'string' &&
    raw.configId.length > 0 &&
    typeof raw.configKeyVersion === 'number' &&
    Number.isSafeInteger(raw.configKeyVersion) &&
    raw.configKeyVersion >= 0 &&
    typeof raw.key === 'string' &&
    fromBase64(raw.key).byteLength === 32;
  if (!ok) {
    throw new RunSliceError('A run slice step key is malformed.', 'RUN_SLICE_MALFORMED');
  }
  const { configId, configKeyVersion, key } = raw as unknown as RunSliceStepKey;
  return { configId, configKeyVersion, key };
}

/** Whether a run slice's absent list is absent or a bounded list of pointers. */
function absentPointersOk(absent: unknown): boolean {
  return (
    absent === undefined ||
    (Array.isArray(absent) &&
      absent.length <= 1000 &&
      absent.every((p) => typeof p === 'string' && p.startsWith('/')))
  );
}

/** A slice's step key, refused when it names another config or content-key version than the leaf keys. */
function sliceStepKeyOf(raw: unknown, slice: SliceKeys): RunSliceStepKey {
  const parsed = parseStepKey(raw);
  if (parsed.configId !== slice.configId || parsed.configKeyVersion !== slice.configKeyVersion) {
    throw new RunSliceError(
      'A run slice step key names another config or content-key version than its leaf keys.',
      'RUN_SLICE_MALFORMED'
    );
  }
  return parsed;
}

/** Parse a run slice from JSON input; RUN_SLICE_MALFORMED when it does not parse. */
export function parseRunSlice(raw: unknown): RunSlice {
  if (!isPlainObject(raw) || raw.v !== 1) {
    throw new RunSliceError('A run slice must be a v1 object.', 'RUN_SLICE_MALFORMED');
  }
  const { slice, baseVersion, policy, expiresAt, absent, stepKey } = raw;
  if (!absentPointersOk(absent)) {
    throw new RunSliceError(
      'A run slice names its absent pointers as a list of pointers.',
      'RUN_SLICE_MALFORMED'
    );
  }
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
  const parsedStepKey = stepKey === undefined ? undefined : sliceStepKeyOf(stepKey, parsedSlice);
  return {
    v: 1,
    slice: parsedSlice,
    baseVersion: baseVersion as number,
    policy: (policy as unknown[]).map(parsePolicyEntry),
    expiresAt: expiresAt as number,
    ...(absent === undefined ? {} : { absent: absent as string[] }),
    ...(parsedStepKey === undefined ? {} : { stepKey: parsedStepKey }),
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
