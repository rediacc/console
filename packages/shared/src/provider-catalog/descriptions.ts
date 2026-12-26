import type { CatalogProvider } from './types.js';

export interface ListSpec {
  url: string;
  /** Dotted path to the array in the response. */
  listPath: string;
  idPath: string;
  namePath?: string;
  /** Dotted path, inside one item, to the region ids offering it (`a[].b` spreads an array). */
  regionsPath?: string;
}

export interface ProviderDescription {
  base: string;
  auth: 'bearer' | 'none';
  extraHeaders?: Record<string, string>;
  regions: ListSpec | { fixed: string[] };
  sizes: ListSpec;
  images?: ListSpec;
}

/** Providers the generic fetcher can drive. AWS (SigV4, aws.ts) and Azure (Entra, azure.ts) have their own clients. */
export const DESCRIPTIONS: Partial<Record<CatalogProvider, ProviderDescription>> = {
  hetzner: {
    base: 'https://api.hetzner.cloud',
    auth: 'bearer',
    // /v1/datacenters is removed (410); locations carry the ids hcloud_server.location takes.
    regions: {
      url: '/v1/locations',
      listPath: 'locations',
      idPath: 'name',
      namePath: 'description',
    },
    sizes: {
      url: '/v1/server_types?per_page=50',
      listPath: 'server_types',
      idPath: 'name',
      namePath: 'description',
      regionsPath: 'prices[].location',
    },
    images: {
      url: '/v1/images?type=system&per_page=50',
      listPath: 'images',
      idPath: 'name',
      namePath: 'description',
    },
  },
  digitalocean: {
    base: 'https://api.digitalocean.com',
    auth: 'bearer',
    regions: {
      url: '/v2/regions?per_page=200',
      listPath: 'regions',
      idPath: 'slug',
      namePath: 'name',
    },
    sizes: {
      url: '/v2/sizes?per_page=200',
      listPath: 'sizes',
      idPath: 'slug',
      regionsPath: 'regions',
    },
    images: {
      url: '/v2/images?type=distribution&per_page=200',
      listPath: 'images',
      idPath: 'slug',
      namePath: 'name',
    },
  },
  linode: {
    base: 'https://api.linode.com',
    auth: 'none',
    regions: {
      url: '/v4/regions?page_size=500',
      listPath: 'data',
      idPath: 'id',
      namePath: 'label',
    },
    sizes: {
      url: '/v4/linode/types?page_size=500',
      listPath: 'data',
      idPath: 'id',
      namePath: 'label',
    },
    images: { url: '/v4/images?page_size=500', listPath: 'data', idPath: 'id', namePath: 'label' },
  },
  vultr: {
    base: 'https://api.vultr.com',
    auth: 'none',
    regions: {
      url: '/v2/regions?per_page=500',
      listPath: 'regions',
      idPath: 'id',
      namePath: 'city',
    },
    sizes: {
      url: '/v2/plans?per_page=500',
      listPath: 'plans',
      idPath: 'id',
      regionsPath: 'locations',
    },
    // The registry's imageAttr is the numeric os_id.
    images: { url: '/v2/os?per_page=500', listPath: 'os', idPath: 'id', namePath: 'name' },
  },
  contabo: {
    base: 'https://api.contabo.com',
    auth: 'bearer',
    extraHeaders: { 'x-request-id': 'catalog' },
    regions: {
      fixed: ['EU', 'US-central', 'US-east', 'US-west', 'SIN', 'UK', 'AUS', 'JPN', 'IND'],
    },
    // Contabo has no product listing API; the productId table lives in FALLBACK_CATALOGS.
    sizes: { url: '', listPath: '', idPath: '' },
    images: {
      url: '/v1/compute/images?size=200',
      listPath: 'data',
      idPath: 'imageId',
      namePath: 'name',
    },
  },
};
