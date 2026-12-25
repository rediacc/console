/**
 * Parameter masking shared by the web (before a history entry leaves the browser), the
 * account route (before insert) and the CLI argv redaction (D7 of
 * agent/plans/PLAN-console-run-index.md).
 *
 * A key is masked when the contract marks the option `sensitive`, when the contract marks the
 * positional of that name `sensitive` (the command source declares it, so a secret positional with
 * an innocuous name such as `ref` is masked by contract), or when the contract does not know the
 * key as an option and its name looks sensitive (the fail-closed fallback, which also covers every
 * positional that declares nothing). A known non-sensitive option keeps its value. Nested objects
 * and arrays are scanned for sensitive key names.
 *
 * A caller that knows the secret values of its session hands them in: each is also masked where it stands inside any
 * other value, such as a password typed into a free-text command. The rest of that text stays.
 */
import { isSensitiveKey } from '../telemetry/utils.js';
import type { ContractCommand } from './types.js';

/** The placeholder a masked value is stored as. */
export const MASKED = '__redacted__';

/** Whether the value under `key` must not be stored or shown. */
export function isSensitiveParam(entry: ContractCommand | undefined, key: string): boolean {
  const option = entry?.options.find((o) => o.long === key);
  if (option) return option.sensitive === true;
  if (entry?.positionals.find((p) => p.name === key)?.sensitive === true) return true;
  return isSensitiveKey(key);
}

/** The shortest value looked for inside a text: a shorter one stands in ordinary words by chance. */
const MIN_VALUE_LENGTH = 6;

/** Replaces each of `secrets` inside a text; longest first, so that a secret that holds another leaves no rest of it. */
function valueMasker(secrets: readonly string[]): (text: string) => string {
  const known = [...new Set(secrets)]
    .filter((secret) => secret.length >= MIN_VALUE_LENGTH)
    .sort((a, b) => b.length - a.length);
  return (text) => known.reduce((rest, secret) => rest.replaceAll(secret, MASKED), text);
}

/** Mask every nested key whose name looks sensitive, through objects and arrays, and every known value. */
function maskNested(value: unknown, maskText: (text: string) => string): unknown {
  if (typeof value === 'string') return maskText(value);
  if (Array.isArray(value)) return value.map((item) => maskNested(item, maskText));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        isSensitiveKey(k) ? MASKED : maskNested(v, maskText),
      ])
    );
  }
  return value;
}

/** A copy of `params` with every sensitive value replaced by {@link MASKED}, and every one of `secrets` inside the others. */
export function maskParams(
  entry: ContractCommand | undefined,
  params: Record<string, unknown>,
  secrets: readonly string[] = []
): Record<string, unknown> {
  const maskText = valueMasker(secrets);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    out[key] = isSensitiveParam(entry, key) ? MASKED : maskNested(value, maskText);
  }
  return out;
}
