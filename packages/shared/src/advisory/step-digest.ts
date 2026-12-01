/**
 * The one digest a command step is bound by, everywhere: the account's recipe grants and per-action passkey
 * challenges (private/account console-stepup.ts re-exports it), and the fix plan's step digests that the executor
 * compares a tool call against (fix-plan.ts). SHA-256 over the binary canonical form of config-crypto
 * (`canonicalize`) of `{pathKey, params, positionals}`, with `params` and `positionals` keyed by their contract
 * names, so key order never changes it and a different target or an extra flag always does. An absent `params` or
 * `positionals` digests as `{}`.
 */
import { canonicalize } from '../config-crypto/canonical.js';

export interface DigestStep {
  pathKey: string;
  params?: Record<string, unknown>;
  positionals?: Record<string, unknown>;
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Lowercase hex SHA-256 of the step's canonical bytes. */
export async function stepDigest(step: DigestStep): Promise<string> {
  const bytes = canonicalize({
    pathKey: step.pathKey,
    params: step.params ?? {},
    positionals: step.positionals ?? {},
  });
  return hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
}
