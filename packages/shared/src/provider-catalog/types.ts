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
  /** AWS access key id and secret (SigV4); the optional session token rides along for temporary credentials. */
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
  /** Azure: a ready Entra access token, or a client-credentials triple the catalog exchanges for one. */
  tenantId?: string;
  clientId?: string;
  clientSecret?: string;
  subscriptionId?: string;
}

export interface FetchInit {
  headers: Record<string, string>;
  method?: 'GET' | 'POST';
  body?: string;
}

export interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  /** Needed by XML APIs (AWS EC2). */
  text?(): Promise<string>;
}

export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResponse>;

export interface FetchCatalogOptions {
  credentials?: CatalogCredentials;
  fetchImpl?: FetchLike;
  /** AWS region the calls go to (default us-east-1) and Azure location sizes and images are read for (default eastus). */
  queryRegion?: string;
  /** Clock for SigV4 signing; tests pin it. */
  now?: () => Date;
}
