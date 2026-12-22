import { awsImages, awsRegions, awsSizes } from './aws.js';
import { azureLists } from './azure.js';
import { DESCRIPTIONS, type ListSpec } from './descriptions.js';
import { FALLBACK_CATALOGS } from './fallbacks.js';
import type {
  CatalogImage,
  CatalogProvider,
  CatalogRegion,
  CatalogSize,
  FetchCatalogOptions,
  FetchLike,
  ProviderCatalog,
} from './types.js';

const DEFAULT_AWS_QUERY_REGION = 'us-east-1';
const DEFAULT_AZURE_QUERY_REGION = 'eastus';

export { FALLBACK_CATALOGS } from './fallbacks.js';
export * from './types.js';

/** One path part applied to every item: the member named `key`, flattened when `spread`. */
function pickPart(items: unknown[], key: string, spread: boolean): unknown[] {
  const next: unknown[] = [];
  for (const item of items) {
    const v = item && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined;
    if (spread && Array.isArray(v)) next.push(...v);
    else if (v !== undefined) next.push(v);
  }
  return next;
}

function pick(value: unknown, path: string): unknown[] {
  let current: unknown[] = [value];
  for (const part of path.split('.')) {
    if (part === '') continue;
    const spread = part.endsWith('[]');
    current = pickPart(current, spread ? part.slice(0, -2) : part, spread);
  }
  return current;
}

function first(value: unknown, path: string): string | undefined {
  const v = pick(value, path)[0];
  return v === undefined || v === null ? undefined : String(v);
}

function parseList(
  body: unknown,
  spec: ListSpec
): Array<{ id: string; name?: string; regions?: string[] }> {
  const items = pick(body, spec.listPath)[0];
  if (!Array.isArray(items)) throw new Error('unexpected response shape');
  const out: Array<{ id: string; name?: string; regions?: string[] }> = [];
  for (const item of items) {
    const id = first(item, spec.idPath);
    if (!id) continue;
    const regions = spec.regionsPath ? pick(item, spec.regionsPath).flat().map(String) : undefined;
    out.push({ id, name: spec.namePath ? first(item, spec.namePath) : undefined, regions });
  }
  return out;
}

async function getJson(
  fetchImpl: FetchLike,
  base: string,
  path: string,
  headers: Record<string, string>
) {
  const res = await fetchImpl(base + path, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function fallback(provider: CatalogProvider, reason: string): ProviderCatalog {
  return {
    ...structuredClone(FALLBACK_CATALOGS[provider]),
    source: 'fallback',
    fallbackReason: reason,
  };
}

/** Why the signed providers cannot be asked, or undefined when the credentials are complete. */
function missingCredentials(
  provider: 'aws' | 'azure',
  c: NonNullable<FetchCatalogOptions['credentials']>
): string | undefined {
  if (provider === 'aws') {
    return c.accessKeyId && c.secretAccessKey ? undefined : 'access key and secret required';
  }
  const signIn = c.token || (c.tenantId && c.clientId && c.clientSecret);
  return c.subscriptionId && signIn
    ? undefined
    : 'subscription id and access token or client credentials required';
}

interface CatalogLists {
  regions: CatalogRegion[];
  sizes: CatalogSize[];
  images: CatalogImage[];
}

/** The lists `read` answers as a live catalog; a failed read or an empty list is the fallback with its reason. */
async function liveCatalog(
  provider: CatalogProvider,
  read: () => Promise<CatalogLists>
): Promise<ProviderCatalog> {
  try {
    const lists = await read();
    if (lists.regions.length === 0 || lists.sizes.length === 0) throw new Error('empty list');
    return { provider, source: 'live', ...lists };
  } catch (error) {
    // Only the message is kept; request headers are never read back into it.
    return fallback(provider, error instanceof Error ? error.message : 'fetch failed');
  }
}

async function signedLists(
  provider: 'aws' | 'azure',
  options: FetchCatalogOptions,
  fetchImpl: FetchLike
): Promise<CatalogLists> {
  const credentials = options.credentials ?? {};
  if (provider === 'azure') {
    return azureLists({
      credentials,
      fetchImpl,
      location: options.queryRegion ?? DEFAULT_AZURE_QUERY_REGION,
    });
  }
  const ctx = {
    credentials,
    fetchImpl,
    region: options.queryRegion ?? DEFAULT_AWS_QUERY_REGION,
    now: (options.now ?? (() => new Date()))(),
  };
  const [regions, sizes, images] = await Promise.all([
    awsRegions(ctx),
    awsSizes(ctx),
    awsImages(ctx),
  ]);
  return { regions, sizes, images };
}

async function fetchSigned(
  provider: 'aws' | 'azure',
  options: FetchCatalogOptions
): Promise<ProviderCatalog> {
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  const missing = missingCredentials(provider, options.credentials ?? {});
  if (missing) return fallback(provider, missing);
  if (!fetchImpl) return fallback(provider, 'no fetch available');
  return await liveCatalog(provider, () => signedLists(provider, options, fetchImpl));
}

/** The request headers of a described provider: JSON, its own extras, and the bearer token when it takes one. */
function catalogHeaders(
  desc: NonNullable<(typeof DESCRIPTIONS)[CatalogProvider]>,
  token: string | undefined
): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json', ...desc.extraHeaders };
  if (desc.auth === 'bearer' && token) headers.authorization = `Bearer ${token}`;
  return headers;
}

/** The three lists of a described provider, read one after the other. */
async function describedLists(
  provider: CatalogProvider,
  desc: NonNullable<(typeof DESCRIPTIONS)[CatalogProvider]>,
  fetchImpl: FetchLike,
  headers: Record<string, string>
): Promise<CatalogLists> {
  const read = async (spec: ListSpec & { url: string }) =>
    parseList(await getJson(fetchImpl, desc.base, spec.url, headers), spec);
  const regions: CatalogRegion[] =
    'fixed' in desc.regions ? desc.regions.fixed.map((id) => ({ id })) : await read(desc.regions);
  const sizes: CatalogSize[] = desc.sizes.url
    ? (await read({ ...desc.sizes, url: desc.sizes.url })).map((s) => ({
        id: s.id,
        name: s.name,
        regions: s.regions && s.regions.length > 0 ? [...new Set(s.regions)] : undefined,
      }))
    : structuredClone(FALLBACK_CATALOGS[provider].sizes);
  const images: CatalogImage[] = desc.images ? await read(desc.images) : [];
  return { regions, sizes, images };
}

/**
 * Fetch region, size and image lists on the caller's side. Any failure (no network, missing token, bad shape)
 * returns the built-in fallback list marked `source: 'fallback'`. The token is used for the Authorization header only.
 */
export async function fetchProviderCatalog(
  provider: CatalogProvider,
  options: FetchCatalogOptions = {}
): Promise<ProviderCatalog> {
  if (provider === 'aws' || provider === 'azure') return fetchSigned(provider, options);
  const desc = DESCRIPTIONS[provider];
  if (!desc) return fallback(provider, 'no live catalog client for this provider');
  const token = options.credentials?.token;
  if (desc.auth === 'bearer' && !token) return fallback(provider, 'token required');
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetchImpl) return fallback(provider, 'no fetch available');
  return await liveCatalog(provider, () =>
    describedLists(provider, desc, fetchImpl, catalogHeaders(desc, token))
  );
}

/** True when the size is offered in the region. A size whose regions the source does not list counts as offered; an unknown size or region does not. */
export function sizeOfferedInRegion(
  provider: CatalogProvider,
  size: string,
  region: string,
  catalog: ProviderCatalog = FALLBACK_CATALOGS[provider]
): boolean {
  if (!catalog.regions.some((r) => r.id === region)) return false;
  const entry = catalog.sizes.find((s) => s.id === size);
  if (!entry) return false;
  return entry.regions === undefined || entry.regions.includes(region);
}
export * from './hints.js';
