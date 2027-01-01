/**
 * The content hash the CLI contract carries as its version (split out of ../generate-cli-contract.ts).
 */

import { createHash } from 'node:crypto';
import type { CliContract } from '../../../shared/src/cli-contract/types.js';

/** JSON with object keys sorted at every level, so the hash ignores key order. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * The contract version (D5): the first 16 hex characters of sha256 over the
 * canonical JSON of the command surface, the languages and the error codes.
 * Translations are left out: they do not change what the executor accepts. The
 * web bundle and the executor ship separately, and what must match is the
 * surface each was built against, not the release tag.
 */
export function contractVersion(
  surface: Pick<CliContract, 'commands' | 'languages' | 'errorCodes'>
): string {
  return createHash('sha256').update(canonicalJson(surface)).digest('hex').slice(0, 16);
}
