/**
 * Normalization of a v3 config document before schema validation.
 *
 * The `resources.storages` family was retired inside schema v3 without a version bump. A config
 * written earlier can still carry it as an empty object, which holds no data, so it is dropped here
 * instead of failing the strict parse. A non-empty `storages` is left in place and stays refused by
 * name in `ResourcesSchema`.
 *
 * One function, reused by every site that turns stored or pulled JSON into a config: the local file
 * load (through `runMigrations`) and the remote-pull cache merge. Pure: the input is not mutated.
 */

import { omitKey } from '../utils/omit-key.js';

function isPlainObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/**
 * A build from before the present stored form of the AI providers (payload.ts) keeps their section as an unknown
 * key of the document it caches, beside the `ai.providers` it knows: empty, or with what a person added there. Both
 * belong together, and of two entries of one name the one that build wrote counts, as `decodeAi` has it.
 *
 * They are for reading until the next pull and no edit of a person: that build carries the section along through
 * every pull, so a provider deleted elsewhere still stands in it under the newest version. Without its version stamp
 * the file is no copy of a known version, so the next pull replaces it and nothing of it is pushed
 * (services/config/local-edit-guard.ts).
 *
 * So a provider that build itself deleted, while the section still held it, is in the loaded document again. It stays
 * there: a read with the server pulls first, one without it refuses such a copy, and `vault disable --local` too.
 */
function withoutProviderSection(doc: Record<string, unknown>): Record<string, unknown> {
  if (!('aiProviders' in doc)) return doc;
  const { aiProviders, ...rest } = doc;
  if (!isPlainObject(aiProviders) || Object.keys(aiProviders).length === 0) return rest;
  const ai = isPlainObject(rest.ai) ? rest.ai : {};
  const own = isPlainObject(ai.providers) ? ai.providers : {};
  const folded = { ...rest, ai: { ...ai, providers: { ...aiProviders, ...own } } };
  return isPlainObject(rest.remote)
    ? { ...folded, remote: omitKey(rest.remote, 'cachedVersion') }
    : folded;
}

export function normalizeV3Document<T>(raw: T): T {
  if (!isPlainObject(raw)) return raw;
  const doc = withoutProviderSection(raw) as T & Record<string, unknown>;
  const resources = doc.resources;
  if (!isPlainObject(resources)) return doc;
  const storages = resources.storages;
  if (!isPlainObject(storages) || Object.keys(storages).length > 0) return doc;
  const rest = Object.fromEntries(Object.entries(resources).filter(([key]) => key !== 'storages'));
  return { ...doc, resources: rest } as T;
}
