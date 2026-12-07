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
 */
import { canonicalize } from '../config-crypto/canonical.js';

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
