import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CATALOG_PROVIDERS,
  FALLBACK_CATALOGS,
  type FetchLike,
  fetchProviderCatalog,
  sizeOfferedInRegion,
} from '../index.js';

const registry = JSON.parse(
  readFileSync(
    new URL('../../../../cli/src/services/tofu/provider-registry.json', import.meta.url),
    'utf8'
  )
) as Record<string, { defaults: Record<string, string>; regionAttr: string; sizeAttr: string }>;

const offline: FetchLike = async () => {
  throw new Error('network off');
};

const json =
  (body: unknown): FetchLike =>
  async () => ({ ok: true, status: 200, json: async () => body });

describe('provider catalogs', () => {
  it('returns the marked fallback list for every provider with the network off', async () => {
    for (const p of CATALOG_PROVIDERS) {
      const c = await fetchProviderCatalog(p, {
        credentials: { token: 'secret-token' },
        fetchImpl: offline,
      });
      expect(c.source).toBe('fallback');
      expect(c.regions.length).toBeGreaterThan(0);
      expect(c.sizes.length).toBeGreaterThan(0);
      expect(JSON.stringify(c)).not.toContain('secret-token');
    }
  });

  it('falls back without a token for bearer providers and never calls the network', async () => {
    let called = false;
    const spy: FetchLike = async () => {
      called = true;
      throw new Error('x');
    };
    const c = await fetchProviderCatalog('hetzner', { fetchImpl: spy });
    expect(c.source).toBe('fallback');
    expect(called).toBe(false);
  });

  it('parses a Hetzner response and sends the bearer token', async () => {
    const seen: string[] = [];
    const f: FetchLike = async (url, init) => {
      seen.push(url, init.headers.authorization ?? '');
      const body = url.includes('locations')
        ? { locations: [{ name: 'fsn1', description: 'Falkenstein' }] }
        : url.includes('server_types')
          ? { server_types: [{ name: 'cx32', prices: [{ location: 'fsn1' }] }] }
          : { images: [{ name: 'ubuntu-24.04' }] };
      return { ok: true, status: 200, json: async () => body };
    };
    const c = await fetchProviderCatalog('hetzner', { credentials: { token: 't' }, fetchImpl: f });
    expect(c.source).toBe('live');
    expect(c.regions[0].id).toBe('fsn1');
    expect(c.sizes[0]).toMatchObject({ id: 'cx32', regions: ['fsn1'] });
    expect(c.images[0].id).toBe('ubuntu-24.04');
    expect(seen).toContain('Bearer t');
    expect(seen.some((s) => s.includes('/v1/datacenters'))).toBe(false);
  });

  it('parses Vultr without auth and keeps numeric os ids as strings', async () => {
    const f: FetchLike = async (url, init) => {
      expect(init.headers.authorization).toBeUndefined();
      const body = url.includes('regions')
        ? { regions: [{ id: 'ewr' }] }
        : url.includes('plans')
          ? { plans: [{ id: 'vc2-2c-8gb', locations: ['ewr'] }] }
          : { os: [{ id: 2284, name: 'Ubuntu 24.04' }] };
      return { ok: true, status: 200, json: async () => body };
    };
    const c = await fetchProviderCatalog('vultr', { fetchImpl: f });
    expect(c.source).toBe('live');
    expect(c.images[0].id).toBe('2284');
  });

  it('falls back on a bad shape and on HTTP errors', async () => {
    expect((await fetchProviderCatalog('linode', { fetchImpl: json({}) })).source).toBe('fallback');
    const bad: FetchLike = async () => ({ ok: false, status: 410, json: async () => ({}) });
    expect((await fetchProviderCatalog('linode', { fetchImpl: bad })).fallbackReason).toBe(
      'HTTP 410'
    );
  });

  it('checks size availability per region', async () => {
    const f: FetchLike = async (url) => ({
      ok: true,
      status: 200,
      json: async () =>
        url.includes('regions')
          ? { regions: [{ slug: 'nyc1' }, { slug: 'fra1' }] }
          : url.includes('sizes')
            ? { sizes: [{ slug: 's-2vcpu-8gb', regions: ['nyc1'] }] }
            : { images: [{ slug: 'ubuntu-24-04-x64' }] },
    });
    const c = await fetchProviderCatalog('digitalocean', {
      credentials: { token: 't' },
      fetchImpl: f,
    });
    expect(sizeOfferedInRegion('digitalocean', 's-2vcpu-8gb', 'nyc1', c)).toBe(true);
    expect(sizeOfferedInRegion('digitalocean', 's-2vcpu-8gb', 'fra1', c)).toBe(false);
    expect(sizeOfferedInRegion('digitalocean', 'nope', 'nyc1', c)).toBe(false);
    expect(sizeOfferedInRegion('hetzner', 'cx32', 'fsn1')).toBe(true);
  });

  it('fallback ids contain the registry defaults for each provider', () => {
    const map: Record<string, string> = {
      hetzner: 'hetznercloud/hcloud',
      digitalocean: 'digitalocean/digitalocean',
      aws: 'hashicorp/aws',
      azure: 'hashicorp/azurerm',
      vultr: 'vultr/vultr',
      linode: 'linode/linode',
      contabo: 'contabo/contabo',
    };
    for (const p of CATALOG_PROVIDERS) {
      const reg = registry[map[p]];
      const cat = FALLBACK_CATALOGS[p];
      expect(cat.regions.map((x) => x.id)).toContain(reg.defaults[reg.regionAttr]);
      expect(cat.sizes.map((x) => x.id)).toContain(reg.defaults[reg.sizeAttr]);
    }
  });

  it('rejects a region the catalog does not list (f4abefd5.1)', () => {
    expect(sizeOfferedInRegion('aws', 't3.medium', 'sa-east-1')).toBe(false);
    expect(sizeOfferedInRegion('hetzner', 'cx32', 'nowhere')).toBe(false);
    expect(sizeOfferedInRegion('hetzner', 'cx32', 'fsn1')).toBe(true);
  });

  it('returns copies so a caller cannot mutate the fallback lists (f4abefd5.2)', async () => {
    const before = FALLBACK_CATALOGS.contabo.sizes.length;
    const f: FetchLike = async () => ({ ok: true, status: 200, json: async () => ({ data: [{ imageId: 'x' }] }) });
    const live = await fetchProviderCatalog('contabo', { credentials: { token: 't' }, fetchImpl: f });
    live.sizes.push({ id: 'junk' });
    const fb = await fetchProviderCatalog('hetzner', { fetchImpl: offline });
    fb.regions.push({ id: 'junk' });
    expect(FALLBACK_CATALOGS.contabo.sizes.length).toBe(before);
    expect(FALLBACK_CATALOGS.hetzner.regions.some((r) => r.id === 'junk')).toBe(false);
  });
});
