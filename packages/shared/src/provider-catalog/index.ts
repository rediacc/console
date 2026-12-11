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

export { FALLBACK_CATALOGS } from './fallbacks.js';
export * from './types.js';

function pick(value: unknown, path: string): unknown[] {
  let current: unknown[] = [value];
  for (const part of path.split('.')) {
    if (part === '') continue;
    const spread = part.endsWith('[]');
    const key = spread ? part.slice(0, -2) : part;
    const next: unknown[] = [];
    for (const item of current) {
      const v =
        item && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined;
      if (spread && Array.isArray(v)) next.push(...v);
      else if (v !== undefined) next.push(v);
    }
    current = next;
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
  return { ...structuredClone(FALLBACK_CATALOGS[provider]), source: 'fallback', fallbackReason: reason };
}

/**
 * Fetch region, size and image lists on the caller's side. Any failure (no network, missing token, bad shape)
 * returns the built-in fallback list marked `source: 'fallback'`. The token is used for the Authorization header only.
 */
export async function fetchProviderCatalog(
  provider: CatalogProvider,
  options: FetchCatalogOptions = {}
): Promise<ProviderCatalog> {
  const desc = DESCRIPTIONS[provider];
  if (!desc) return fallback(provider, 'no live catalog client for this provider');
  const token = options.credentials?.token;
  if (desc.auth === 'bearer' && !token) return fallback(provider, 'token required');
  const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  if (!fetchImpl) return fallback(provider, 'no fetch available');
  const headers: Record<string, string> = { accept: 'application/json', ...desc.extraHeaders };
  if (desc.auth === 'bearer' && token) headers.authorization = `Bearer ${token}`;
  try {
    const regions: CatalogRegion[] =
      'fixed' in desc.regions
        ? desc.regions.fixed.map((id) => ({ id }))
        : parseList(await getJson(fetchImpl, desc.base, desc.regions.url, headers), desc.regions);
    const sizes: CatalogSize[] = desc.sizes.url
      ? parseList(await getJson(fetchImpl, desc.base, desc.sizes.url, headers), desc.sizes).map(
          (s) => ({
            id: s.id,
            name: s.name,
            regions: s.regions && s.regions.length > 0 ? [...new Set(s.regions)] : undefined,
          })
        )
      : structuredClone(FALLBACK_CATALOGS[provider].sizes);
    const images: CatalogImage[] = desc.images
      ? parseList(await getJson(fetchImpl, desc.base, desc.images.url, headers), desc.images)
      : [];
    if (regions.length === 0 || sizes.length === 0) throw new Error('empty list');
    return { provider, source: 'live', regions, sizes, images };
  } catch (error) {
    // Only the message is kept; request headers are never read back into it.
    return fallback(provider, error instanceof Error ? error.message : 'fetch failed');
  }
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
