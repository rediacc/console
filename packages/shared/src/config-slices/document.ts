/**
 * The bridge between a config document and the wire sections slices and write intents are cut from.
 *
 * Sections are the blob half of `toFullConfig` (config-schema/payload.ts): the synced document in
 * the wire encoding, `resources.*` and `credentials.*` hoisted one level, envelope keys removed. A
 * slice's leaves and a run's intents are pointers into exactly that shape, which is also the shape
 * every v5 leaf is sealed in.
 */

import type { FullConfig } from '../config-crypto/types.js';
import { fromFullConfig, toFullConfig } from '../config-schema/payload.js';
import type { RdcConfig } from '../config-schema/schemas.js';

const ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'envelopeVersion',
  'id',
  'version',
  'sdkEpoch',
  'teamId',
  'orgId',
  'lastModified',
  'commitments',
  'wrappedConfigKey',
  'configKeyVersion',
  'cekGeneration',
]);

/** The wire sections of a document. */
export function wireSections(config: RdcConfig): Record<string, unknown> {
  const doc = JSON.parse(JSON.stringify(config)) as RdcConfig;
  const full = toFullConfig(doc, { version: doc.version, sdkEpoch: 0 }) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(full)) {
    if (!ENVELOPE_KEYS.has(key) && value !== undefined) out[key] = value;
  }
  return out;
}

/** A document rebuilt from wire sections, at `version`. */
export function documentFromSections(
  sections: Record<string, unknown>,
  params: { id: string; version: number }
): RdcConfig {
  const full = {
    envelopeVersion: 5,
    id: params.id,
    version: params.version,
    sdkEpoch: 0,
    commitments: { alg: 'HMAC-SHA256', fckSalt: '', fields: {} },
    ...sections,
  } as FullConfig;
  return fromFullConfig(full);
}
