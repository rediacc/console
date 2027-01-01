import { toFullConfig } from '@rediacc/shared/config-schema';
import { type RdcConfig } from '../types/index.js';

export function countResources(config: RdcConfig): { machines: number; repos: number } {
  const r = config.resources;
  return {
    machines: Object.keys(r?.machines ?? {}).length,
    repos: Object.keys(r?.repositories ?? {}).length,
  };
}

/** Sections that hold preferences, not data: a login writes `account` by itself, and `defaults` is a language or a size. */
export const PREFERENCE_SECTIONS: ReadonlySet<string> = new Set(['account', 'defaults']);

/** Envelope fields toFullConfig adds; they say nothing about the content an enable would replace. */
const ENVELOPE_KEYS = new Set([
  'envelopeVersion',
  'id',
  'version',
  'sdkEpoch',
  'teamId',
  'commitments',
]);

/**
 * Runtime state is merged into the cache per repo (remote-cache.ts `mergeState`), never replaced
 * wholesale, so it is not content an enable could lose.
 */
const MERGED_SECTIONS = new Set(['state']);

/**
 * The synced half of a config: exactly what a push carries (toFullConfig), minus the envelope, with
 * empty sections dropped so an absent family and an empty one compare equal.
 */
export function syncedContent(config: RdcConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(toFullConfig(config, { version: 0, sdkEpoch: 0 }))) {
    if (ENVELOPE_KEYS.has(key) || MERGED_SECTIONS.has(key) || isEmpty(value)) continue;
    out[key] = value;
  }
  return out;
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (Array.isArray(value)) return value.length === 0;
  return typeof value === 'object' && Object.keys(value).length === 0;
}

/** JSON with object keys sorted at every level, so key order never reads as a difference. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v
  );
}

/**
 * Whether taking the store's copy would replace local content the user could lose (F17b): the whole
 * synced projection is compared, not only `resources`, so local ssh credentials, policy, infra, org
 * secrets and datastores are protected by the same prompt. `account` and `defaults` alone do not
 * count as local content (login writes `account` on its own, and a language or default size is a
 * preference, not data), but once there is content they take part in the comparison.
 */
