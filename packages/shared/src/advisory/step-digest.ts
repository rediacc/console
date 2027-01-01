/**
 * The one digest a command step is bound by, everywhere: the account's recipe grants and per-action passkey
 * challenges (private/account console-stepup.ts), the fix plan's step digests that the executor compares a tool
 * call against (fix-plan.ts), and the action requests an approver taps (approval/request.ts).
 *
 * The digest is keyed (PLAN-cli-approval-tap AP17, R7): each param and positional commits through its keyed value
 * hash, HMAC-SHA256 under the config's step key ({@link keyedValueHash}), never through the raw value. The step key
 * is derived from the config's content key and is held by the CLI, the browser and the executor, never by the
 * account server. {@link hashStep} turns a raw step into its wire form (every value hashed, a readable contract slot
 * as a tagged plain value, the config key named), and {@link hashedStepDigest} is the lowercase hex SHA-256 of the
 * binary canonical form of config-crypto (`canonicalize`) of `{pathKey, params, positionals, keyRef}` over those
 * hashes. The account server recomputes the digest from the wire form without the key, and cannot confirm a guess
 * at a weak value from it; {@link keyedStepDigest} is the same digest for a holder of the raw step and the key.
 *
 * `params` and `positionals` are keyed by their contract names, so key order never changes the digest and a
 * different target or an extra flag always does. An unset entry (absent, null or false) digests as absent. A run's
 * values come from argv and the contract (strings, numbers, booleans, arrays of them), so the one-key
 * `{"$sha256": <64 hex>}` and `{"$plain": <value>}` objects are reserved as the hashed and readable forms.
 */

import { exportAesKey } from '../config-crypto/aes.js';
import { canonicalize } from '../config-crypto/canonical.js';
import { hkdfDeriveRaw } from '../config-crypto/hkdf.js';

/** The config whose step key hashed a step's values: a rotation of its content key moves the version. */
export interface StepKeyRef {
  configId: string;
  configKeyVersion: number;
}

export interface DigestStep {
  pathKey: string;
  params?: Record<string, unknown>;
  positionals?: Record<string, unknown>;
  /** Set on a keyed hashed step (AP17): the config and content-key version its values were hashed under. */
  keyRef?: StepKeyRef;
}

/** The key of the hashed form of a step value. */
export const HASHED_VALUE_KEY = '$sha256';

/** A step value a party holds only as its value hash: `{"$sha256": <lowercase hex value hash>}`. */
export interface HashedStepValue {
  [HASHED_VALUE_KEY]: string;
}

const VALUE_DOMAIN = new TextEncoder().encode('rediacc-step-value-v1\0');
const HEX64 = /^[0-9a-f]{64}$/;

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Lower-case hex SHA-256. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}

/** Whether `value` is the hashed form of a step value: an object with the one key `$sha256` naming 64 hex digits. */
export function isHashedStepValue(value: unknown): value is HashedStepValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length === 1 &&
    keys[0] === HASHED_VALUE_KEY &&
    typeof (value as Record<string, unknown>)[HASHED_VALUE_KEY] === 'string' &&
    HEX64.test((value as Record<string, string>)[HASHED_VALUE_KEY] as string)
  );
}

/** The key of the tagged plain form of a readable step value (AP17 display ruling). */
export const PLAIN_VALUE_KEY = '$plain';

/** A step value a contract row marks readable, carried in plain and committed as such: `{"$plain": <value>}`. */
export interface PlainStepValue {
  [PLAIN_VALUE_KEY]: unknown;
}

/** Whether `value` is the tagged plain form of a readable step value: an object with the one key `$plain`. */
export function isPlainStepValue(value: unknown): value is PlainStepValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === PLAIN_VALUE_KEY;
}

/** Whether the contract row behind a slot is readable: its value travels as a tagged plain value, not a hash. */
export type SlotReadable = (where: 'params' | 'positionals', key: string) => boolean;

const NONE_READABLE: SlotReadable = () => false;

/** The fixed label the step key derives under and a keyed value hash is domain-separated by. */
export const STEP_VALUE_LABEL = 'rediacc-step-value-v1';

/** A step carries a value that is not in its keyed hashed form, where a digest needs the key to hash it. */
export class RawStepValueError extends Error {
  constructor(
    readonly where: 'params' | 'positionals' | 'keyRef',
    readonly key: string
  ) {
    super(
      where === 'keyRef'
        ? 'The step names no config key it was hashed under'
        : `The step value ${where}.${key} is not in its keyed hashed form`
    );
    this.name = 'RawStepValueError';
  }
}

/**
 * The fingerprint key of one config at one content-key version (AP17): the HMAC key bytes, and the config and key
 * version a keyed digest names, so a rotation of the content key refuses an approval taken under the old one.
 */
export interface StepKey extends StepKeyRef {
  key: Uint8Array;
}

/** The fingerprint key bytes of a config: HKDF-SHA256 of its content key's bytes under the fixed label, nothing stored. */
export function deriveStepKey(contentKeyBytes: Uint8Array): Promise<Uint8Array> {
  return hkdfDeriveRaw(contentKeyBytes, new Uint8Array(0), STEP_VALUE_LABEL);
}

/** The step key of a config from its unwrapped content key (an extractable AES key) and the version it was unwrapped at. */
export async function configStepKey(contentKey: CryptoKey, ref: StepKeyRef): Promise<StepKey> {
  return {
    key: await deriveStepKey(await exportAesKey(contentKey)),
    configId: ref.configId,
    configKeyVersion: ref.configKeyVersion,
  };
}

/**
 * The keyed value hash a keyed digest commits to: lowercase hex HMAC-SHA256(key, "rediacc-step-value-v1" || 0x00 ||
 * canonicalize(v)). A value already in its hashed form answers the hash it carries. A holder of a hashed step
 * without the key cannot confirm a guess at a weak secret.
 */
export async function keyedValueHash(value: unknown, stepKey: StepKey): Promise<string> {
  if (isHashedStepValue(value)) return value[HASHED_VALUE_KEY];
  const body = canonicalize(value);
  const bytes = new Uint8Array(VALUE_DOMAIN.length + body.length);
  bytes.set(VALUE_DOMAIN, 0);
  bytes.set(body, VALUE_DOMAIN.length);
  const mac = await crypto.subtle.importKey(
    'raw',
    stepKey.key as Uint8Array<ArrayBuffer>,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', mac, bytes as Uint8Array<ArrayBuffer>));
}

/** Whether a slot value is unset (absent, null or false): it digests as absent and reveals nothing. */
function isUnset(value: unknown): boolean {
  return value === undefined || value === null || value === false;
}

async function keyedSlots(
  where: 'params' | 'positionals',
  slots: Record<string, unknown> | undefined,
  stepKey: StepKey,
  readable: SlotReadable
): Promise<Record<string, unknown> | undefined> {
  if (slots === undefined) return undefined;
  const entries = Object.entries(slots).filter(([, v]) => !isUnset(v));
  const hashed = await Promise.all(
    entries.map(async ([k, v]) => {
      if (isHashedStepValue(v) || isPlainStepValue(v)) return [k, v] as const;
      if (readable(where, k)) return [k, { [PLAIN_VALUE_KEY]: v }] as const;
      return [k, { [HASHED_VALUE_KEY]: await keyedValueHash(v, stepKey) }] as const;
    })
  );
  return Object.fromEntries(hashed);
}

/**
 * A copy of the step with every value in its keyed hashed form and the key it was hashed under named: the
 * structure readable, no value, the shape sent on the wire. A slot `readable` names (a contract row of the
 * readable display class) travels as its tagged plain value instead, and the digest commits to it as such.
 */
export async function hashStep(
  step: DigestStep,
  stepKey: StepKey,
  readable: SlotReadable = NONE_READABLE
): Promise<DigestStep> {
  const out: DigestStep = { pathKey: step.pathKey };
  const params = await keyedSlots('params', step.params, stepKey, readable);
  const positionals = await keyedSlots('positionals', step.positionals, stepKey, readable);
  if (params !== undefined) out.params = params;
  if (positionals !== undefined) out.positionals = positionals;
  out.keyRef = { configId: stepKey.configId, configKeyVersion: stepKey.configKeyVersion };
  return out;
}

/** The slots of a step holding a tagged plain value; only a readable contract row may. */
export function plainTaggedSlots(
  step: DigestStep
): Array<{ where: 'params' | 'positionals'; key: string }> {
  const found: Array<{ where: 'params' | 'positionals'; key: string }> = [];
  for (const where of ['params', 'positionals'] as const) {
    for (const [key, v] of Object.entries(step[where] ?? {})) {
      if (isPlainStepValue(v)) found.push({ where, key });
    }
  }
  return found;
}

/** The slots of a step that still hold an untagged plain value; empty for a step fit for {@link hashedStepDigest}. */
export function rawStepSlots(
  step: DigestStep
): Array<{ where: 'params' | 'positionals'; key: string }> {
  const found: Array<{ where: 'params' | 'positionals'; key: string }> = [];
  for (const where of ['params', 'positionals'] as const) {
    for (const [key, v] of Object.entries(step[where] ?? {})) {
      if (!isUnset(v) && !isHashedStepValue(v) && !isPlainStepValue(v)) found.push({ where, key });
    }
  }
  return found;
}

/** Whether a step names a well-formed config key reference. */
export function hasStepKeyRef(step: DigestStep): step is DigestStep & { keyRef: StepKeyRef } {
  const ref = step.keyRef;
  return (
    ref !== undefined &&
    typeof ref.configId === 'string' &&
    ref.configId.length > 0 &&
    Number.isSafeInteger(ref.configKeyVersion) &&
    ref.configKeyVersion >= 0
  );
}

function hashesOf(
  where: 'params' | 'positionals',
  slots: Record<string, unknown> | undefined
): Record<string, unknown> {
  // A hashed value commits as its hex string and a readable one as its one-key `$plain` object, so the two never
  // collide in the canonical bytes.
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(slots ?? {})) {
    if (isUnset(v)) continue;
    if (isPlainStepValue(v)) out[k] = { [PLAIN_VALUE_KEY]: v[PLAIN_VALUE_KEY] };
    else if (isHashedStepValue(v)) out[k] = v[HASHED_VALUE_KEY];
    else throw new RawStepValueError(where, k);
  }
  return out;
}

/**
 * The digest of a fully hashed step: lowercase hex SHA-256 of the canonical step over its keyed value hashes and
 * the config key it names. The account server calls this on what a client sent; a plain value, or a step naming
 * no key, is a {@link RawStepValueError}, never hashed unkeyed.
 */
export function hashedStepDigest(step: DigestStep): Promise<string> {
  return Promise.resolve().then(() => {
    if (!hasStepKeyRef(step)) throw new RawStepValueError('keyRef', 'keyRef');
    return sha256Hex(
      canonicalize({
        pathKey: step.pathKey,
        params: hashesOf('params', step.params),
        positionals: hashesOf('positionals', step.positionals),
        keyRef: { configId: step.keyRef.configId, configKeyVersion: step.keyRef.configKeyVersion },
      })
    );
  });
}

/** The digest of a raw step, for a holder of the step key (the CLI, the browser, the executor). */
export async function keyedStepDigest(
  step: DigestStep,
  stepKey: StepKey,
  readable: SlotReadable = NONE_READABLE
): Promise<string> {
  return hashedStepDigest(await hashStep(step, stepKey, readable));
}
