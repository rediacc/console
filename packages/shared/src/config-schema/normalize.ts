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

function isPlainObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/**
 * A build from before the present stored form of the AI providers (payload.ts) keeps their section as an unknown
 * key of the document it caches, beside the `ai.providers` it knows: empty, or with what a person added there. Both
 * belong together, and of two entries of one name the one that build wrote counts, as `decodeAi` has it. Like every
 * cached value they hold until the next pull, whose `ai` replaces them (remote-cache.ts `overlayDeviceLocal`).
 */
function withoutProviderSection(doc: Record<string, unknown>): Record<string, unknown> {
  if (!('aiProviders' in doc)) return doc;
  const { aiProviders, ...rest } = doc;
  if (!isPlainObject(aiProviders) || Object.keys(aiProviders).length === 0) return rest;
  const ai = isPlainObject(rest.ai) ? rest.ai : {};
  const own = isPlainObject(ai.providers) ? ai.providers : {};
  return { ...rest, ai: { ...ai, providers: { ...aiProviders, ...own } } };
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
