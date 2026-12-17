/**
 * The one digest a command step is bound by, everywhere: the account's recipe grants and per-action passkey
 * challenges (private/account console-stepup.ts re-exports it), the fix plan's step digests that the executor
 * compares a tool call against (fix-plan.ts), and the action requests an approver taps (approval/request.ts).
 *
 * The digest is secret-blind (PLAN-cli-approval-tap AP15): it commits to each param and positional through its own
 * value hash, never to the raw value. `stepValueHash(v)` is the lowercase hex
 * SHA-256("rediacc-step-value-v1" || 0x00 || canonicalize(v)), and the digest is the lowercase hex SHA-256 of the
 * binary canonical form of config-crypto (`canonicalize`) of `{pathKey, params, positionals}` with every value
 * replaced by its value hash. A party that must not see a value holds its {@link HashedStepValue} instead,
 * `{"$sha256": <value hash>}`, and computes the same digest: a requester sends a sensitive option hashed, and the
 * account server recomputes the digest the executor and `admitRun` compute from the raw run, without the secret.
 *
 * `params` and `positionals` are keyed by their contract names, so key order never changes the digest and a
 * different target or an extra flag always does. An absent `params` or `positionals` digests as `{}`, and an entry
 * whose value is `undefined` digests as absent. A run's values come from argv and the contract (strings, numbers,
 * booleans, arrays of them), so the one-key `{"$sha256": <64 hex>}` object is reserved as the hashed form.
 *
 * AP17 (R7) keyed form: {@link keyedValueHash}, {@link hashStep}, {@link hashedStepDigest} and
 * {@link keyedStepDigest} at the end of this file. The unkeyed functions above them (`stepValueHash`,
 * `hashStepValue`, `blindStep`, `stepDigest`) are the legacy path that the callers not yet moved still use; they
 * are deleted with the last such caller (PLAN-cli-approval-tap AP17 HANDOVER), leaving no dual path.
 */
import { canonicalize } from '../config-crypto/canonical.js';
import { hkdfDeriveRaw } from '../config-crypto/hkdf.js';

export interface DigestStep {
  pathKey: string;
  params?: Record<string, unknown>;
  positionals?: Record<string, unknown>;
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

async function sha256Hex(bytes: Uint8Array): Promise<string> {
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

/**
 * The value hash a digest commits to; a value already in its hashed form answers the hash it carries.
 * The hash is unsalted and unkeyed (the digest must recompute identically on both sides), so a holder of a
 * blinded step can confirm a guess at a low-entropy value such as a short password (review 2a4eea79.2).
 */
export function stepValueHash(value: unknown): Promise<string> {
  if (isHashedStepValue(value)) return Promise.resolve(value[HASHED_VALUE_KEY]);
  // A canonicalize failure is a rejection, as when this function was async: callers use .then/.catch.
  return Promise.resolve().then(() => {
    const body = canonicalize(value);
    const bytes = new Uint8Array(VALUE_DOMAIN.length + body.length);
    bytes.set(VALUE_DOMAIN, 0);
    bytes.set(body, VALUE_DOMAIN.length);
    return sha256Hex(bytes);
  });
}

/** The hashed form of a step value, the shape a party sends in place of a value it must not reveal. */
export async function hashStepValue(value: unknown): Promise<HashedStepValue> {
  return { [HASHED_VALUE_KEY]: await stepValueHash(value) };
}

/**
 * Every value of a params or positionals record replaced by its value hash, `undefined` entries dropped. An array
 * (the old positional shape) keeps its array form, so it never digests like the record of the same values.
 */
async function hashedSlots(slots: Record<string, unknown> | undefined): Promise<unknown> {
  if (slots === undefined) return {};
  if (Array.isArray(slots)) return Promise.all(slots.map((v) => stepValueHash(v)));
  const entries = Object.entries(slots).filter(([, v]) => v !== undefined);
  const hashed = await Promise.all(
    entries.map(async ([k, v]) => [k, await stepValueHash(v)] as const)
  );
  return Object.fromEntries(hashed);
}

/**
 * A copy of the step with the values `blind` names replaced by their hashed form; the digest is unchanged. `blind`
 * is asked once per entry with where it sits, its key and its value.
 */
export async function blindStep(
  step: DigestStep,
  blind: (where: 'params' | 'positionals', key: string, value: unknown) => boolean
): Promise<DigestStep> {
  const blindRecord = async (
    where: 'params' | 'positionals',
    slots: Record<string, unknown> | undefined
  ): Promise<Record<string, unknown> | undefined> => {
    if (slots === undefined) return undefined;
    const out = await Promise.all(
      Object.entries(slots).map(async ([k, v]) => [
        k,
        v !== undefined && !isHashedStepValue(v) && blind(where, k, v) ? await hashStepValue(v) : v,
      ])
    );
    return Object.fromEntries(out);
  };
  const out: DigestStep = { pathKey: step.pathKey };
  const params = await blindRecord('params', step.params);
  const positionals = await blindRecord('positionals', step.positionals);
  if (params !== undefined) out.params = params;
  if (positionals !== undefined) out.positionals = positionals;
  return out;
}

/** Lowercase hex SHA-256 of the step's canonical bytes over its value hashes. */
export async function stepDigest(step: DigestStep): Promise<string> {
  return sha256Hex(
    canonicalize({
      pathKey: step.pathKey,
      params: await hashedSlots(step.params),
      positionals: await hashedSlots(step.positionals),
    })
  );
}

// ─── AP17: the keyed form ────────────────────────────────────────────────────

/** The fixed label the step key derives under and a keyed value hash is domain-separated by. */
export const STEP_VALUE_LABEL = 'rediacc-step-value-v1';

/** A step carries a value that is not in its keyed hashed form, where a digest needs the key to hash it. */
export class RawStepValueError extends Error {
  constructor(
    readonly where: 'params' | 'positionals',
    readonly key: string
  ) {
    super(`The step value ${where}.${key} is not in its keyed hashed form`);
    this.name = 'RawStepValueError';
  }
}

/** The fingerprint key of a config: HKDF-SHA256 of its content key's bytes under the fixed label, nothing stored. */
export function deriveStepKey(contentKeyBytes: Uint8Array): Promise<Uint8Array> {
  return hkdfDeriveRaw(contentKeyBytes, new Uint8Array(0), STEP_VALUE_LABEL);
}

/**
 * The keyed value hash a keyed digest commits to: lowercase hex HMAC-SHA256(key, "rediacc-step-value-v1" || 0x00 ||
 * canonicalize(v)). A value already in its hashed form answers the hash it carries. A holder of a hashed step
 * without the key cannot confirm a guess at a weak secret.
 */
export async function keyedValueHash(value: unknown, key: Uint8Array): Promise<string> {
  if (isHashedStepValue(value)) return value[HASHED_VALUE_KEY];
  const body = canonicalize(value);
  const bytes = new Uint8Array(VALUE_DOMAIN.length + body.length);
  bytes.set(VALUE_DOMAIN, 0);
  bytes.set(body, VALUE_DOMAIN.length);
  const mac = await crypto.subtle.importKey(
    'raw',
    key as Uint8Array<ArrayBuffer>,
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
  slots: Record<string, unknown> | undefined,
  key: Uint8Array
): Promise<Record<string, unknown> | undefined> {
  if (slots === undefined) return undefined;
  const entries = Object.entries(slots).filter(([, v]) => !isUnset(v));
  const hashed = await Promise.all(
    entries.map(
      async ([k, v]) => [k, { [HASHED_VALUE_KEY]: await keyedValueHash(v, key) }] as const
    )
  );
  return Object.fromEntries(hashed);
}

/** A copy of the step with every value in its keyed hashed form: the structure readable, no value, the shape sent on the wire. */
export async function hashStep(step: DigestStep, key: Uint8Array): Promise<DigestStep> {
  const out: DigestStep = { pathKey: step.pathKey };
  const params = await keyedSlots(step.params, key);
  const positionals = await keyedSlots(step.positionals, key);
  if (params !== undefined) out.params = params;
  if (positionals !== undefined) out.positionals = positionals;
  return out;
}

/** The slots of a step that still hold a plain value; empty for a step fit for {@link hashedStepDigest}. */
export function rawStepSlots(
  step: DigestStep
): Array<{ where: 'params' | 'positionals'; key: string }> {
  const found: Array<{ where: 'params' | 'positionals'; key: string }> = [];
  for (const where of ['params', 'positionals'] as const) {
    for (const [key, v] of Object.entries(step[where] ?? {})) {
      if (!isUnset(v) && !isHashedStepValue(v)) found.push({ where, key });
    }
  }
  return found;
}

function hashesOf(
  where: 'params' | 'positionals',
  slots: Record<string, unknown> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(slots ?? {})) {
    if (isUnset(v)) continue;
    if (!isHashedStepValue(v)) throw new RawStepValueError(where, k);
    out[k] = v[HASHED_VALUE_KEY];
  }
  return out;
}

/**
 * The digest of a fully hashed step: lowercase hex SHA-256 of the canonical step over its keyed value hashes. The
 * account server calls this on what a client sent, and a plain value is a {@link RawStepValueError}, never hashed
 * unkeyed.
 */
export function hashedStepDigest(step: DigestStep): Promise<string> {
  return Promise.resolve().then(() =>
    sha256Hex(
      canonicalize({
        pathKey: step.pathKey,
        params: hashesOf('params', step.params),
        positionals: hashesOf('positionals', step.positionals),
      })
    )
  );
}

/** The digest of a raw step, for a holder of the step key (the CLI, the browser, the executor). */
export async function keyedStepDigest(step: DigestStep, key: Uint8Array): Promise<string> {
  return hashedStepDigest(await hashStep(step, key));
}
