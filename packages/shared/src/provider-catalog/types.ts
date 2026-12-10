export const CATALOG_PROVIDERS = [
  'hetzner',
  'digitalocean',
  'aws',
  'azure',
  'vultr',
  'linode',
  'contabo',
] as const;

export type CatalogProvider = (typeof CATALOG_PROVIDERS)[number];

/** Where a catalog came from: the provider's API, or the built-in fallback list. */
export type CatalogSource = 'live' | 'fallback';

export interface CatalogRegion {
  /** The value OpenTofu's regionAttr takes. */
  id: string;
  name?: string;
}

export interface CatalogSize {
  /** The value OpenTofu's sizeAttr takes. */
  id: string;
  name?: string;
  /** Regions offering this size; absent means the source does not say. */
  regions?: string[];
}

export interface CatalogImage {
  /** The value OpenTofu's imageAttr takes. */
  id: string;
  name?: string;
}

export interface ProviderCatalog {
  provider: CatalogProvider;
  source: CatalogSource;
  /** Why the fallback list was used (never carries a token). */
  fallbackReason?: string;
  regions: CatalogRegion[];
  sizes: CatalogSize[];
  images: CatalogImage[];
}

export interface CatalogCredentials {
  /** Bearer token or OAuth access token. Used for the request header only. */
  token?: string;
}

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface FetchCatalogOptions {
  credentials?: CatalogCredentials;
  fetchImpl?: FetchLike;
}
