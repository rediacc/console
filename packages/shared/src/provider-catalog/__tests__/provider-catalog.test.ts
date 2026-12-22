import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareCodeUnits } from '../../mcp/schema.js';
import {
  CATALOG_PROVIDERS,
  FALLBACK_CATALOGS,
  type FetchLike,
  fetchProviderCatalog,
  PROVIDER_FIELD_HINTS,
  sizeOfferedInRegion,
} from '../index.js';

const registry = JSON.parse(
  readFileSync(
    new URL('../../../../cli/src/services/tofu/provider-registry.json', import.meta.url),
    'utf8'
  )
) as Record<string, { defaults: Record<string, string>; regionAttr: string; sizeAttr: string }>;

const offline: FetchLike = () => Promise.reject(new Error('network off'));

/** A 200 answer carrying `body` as its JSON. */
const reply = (body: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

const json =
  (body: unknown): FetchLike =>
  () =>
    reply(body);

/** The body of the first route whose needle the URL holds, else `rest`. */
function bodyFor(url: string, routes: [string, unknown][], rest: unknown): unknown {
  return routes.find(([needle]) => url.includes(needle))?.[1] ?? rest;
}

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
    const spy: FetchLike = () => {
      called = true;
      return Promise.reject(new Error('x'));
    };
    const c = await fetchProviderCatalog('hetzner', { fetchImpl: spy });
    expect(c.source).toBe('fallback');
    expect(called).toBe(false);
  });

  it('parses a Hetzner response and sends the bearer token', async () => {
    const seen: string[] = [];
    const f: FetchLike = (url, init) => {
      seen.push(url, init.headers.authorization ?? '');
      return reply(
        bodyFor(
          url,
          [
            ['locations', { locations: [{ name: 'fsn1', description: 'Falkenstein' }] }],
            ['server_types', { server_types: [{ name: 'cx32', prices: [{ location: 'fsn1' }] }] }],
          ],
          { images: [{ name: 'ubuntu-24.04' }] }
        )
      );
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
    const f: FetchLike = (url, init) => {
      expect(init.headers.authorization).toBeUndefined();
      return reply(
        bodyFor(
          url,
          [
            ['regions', { regions: [{ id: 'ewr' }] }],
            ['plans', { plans: [{ id: 'vc2-2c-8gb', locations: ['ewr'] }] }],
          ],
          { os: [{ id: 2284, name: 'Ubuntu 24.04' }] }
        )
      );
    };
    const c = await fetchProviderCatalog('vultr', { fetchImpl: f });
    expect(c.source).toBe('live');
    expect(c.images[0].id).toBe('2284');
  });

  it('falls back on a bad shape and on HTTP errors', async () => {
    expect((await fetchProviderCatalog('linode', { fetchImpl: json({}) })).source).toBe('fallback');
    const bad: FetchLike = () =>
      Promise.resolve({ ok: false, status: 410, json: () => Promise.resolve({}) });
    expect((await fetchProviderCatalog('linode', { fetchImpl: bad })).fallbackReason).toBe(
      'HTTP 410'
    );
  });

  it('checks size availability per region', async () => {
    const f: FetchLike = (url) =>
      reply(
        bodyFor(
          url,
          [
            ['regions', { regions: [{ slug: 'nyc1' }, { slug: 'fra1' }] }],
            ['sizes', { sizes: [{ slug: 's-2vcpu-8gb', regions: ['nyc1'] }] }],
          ],
          { images: [{ slug: 'ubuntu-24-04-x64' }] }
        )
      );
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
    const f = json({ data: [{ imageId: 'x' }] });
    const live = await fetchProviderCatalog('contabo', {
      credentials: { token: 't' },
      fetchImpl: f,
    });
    live.sizes.push({ id: 'junk' });
    const fb = await fetchProviderCatalog('hetzner', { fetchImpl: offline });
    fb.regions.push({ id: 'junk' });
    expect(FALLBACK_CATALOGS.contabo.sizes.length).toBe(before);
    expect(FALLBACK_CATALOGS.hetzner.regions.some((r) => r.id === 'junk')).toBe(false);
  });

  describe('AWS (SigV4)', () => {
    const creds = {
      accessKeyId: 'AKIAFAKEFAKEFAKE',
      secretAccessKey: 'fake-secret-key',
      sessionToken: 'fake-session',
    };
    const now = () => new Date('2026-01-02T03:04:05Z');
    const xml = (s: string) => ({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
      text: () => Promise.resolve(s),
    });
    const zones = (url: string) => {
      const reg = /ec2\.([a-z0-9-]+)\./.exec(url)![1];
      return `<r><availabilityZoneInfo><item><zoneName>${reg}a</zoneName><zoneState>available</zoneState></item><item><zoneName>${reg}b</zoneName><zoneState>impaired</zoneState></item></availabilityZoneInfo></r>`;
    };
    const instanceTypes = (url: string) =>
      url.includes('NextToken')
        ? '<r><instanceTypeSet><item><instanceType>m5.large</instanceType></item></instanceTypeSet></r>'
        : '<r><instanceTypeSet><item><instanceType>t3.large</instanceType></item></instanceTypeSet><nextToken>tok1</nextToken></r>';
    const ec2Body = (url: string): string => {
      if (url.includes('DescribeRegions'))
        return '<r><regionInfo><item><regionName>us-east-1</regionName></item><item><regionName>eu-west-1</regionName></item></regionInfo></r>';
      if (url.includes('DescribeAvailabilityZones')) return zones(url);
      if (url.includes('DescribeInstanceTypes')) return instanceTypes(url);
      return '<r><imagesSet><item><imageId>ami-0abc</imageId><name>ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-1</name></item></imagesSet></r>';
    };
    const aws: FetchLike & { calls?: Array<{ url: string; headers: Record<string, string> }> } = (
      url,
      init
    ) => {
      aws.calls?.push({ url, headers: init.headers });
      return Promise.resolve(xml(ec2Body(url)));
    };

    it('lists zones, paged sizes and AMIs live with signed requests', async () => {
      aws.calls = [];
      const c = await fetchProviderCatalog('aws', { credentials: creds, fetchImpl: aws, now });
      expect(c.source).toBe('live');
      expect(c.regions.map((r) => r.id)).toEqual(['us-east-1a', 'eu-west-1a']);
      expect(c.sizes.map((s) => s.id)).toEqual(['t3.large', 'm5.large']);
      expect(c.images[0].id).toBe('ami-0abc');
      const sample = aws.calls.find((x) => x.url.includes('DescribeRegions'))!;
      expect(sample.headers.authorization).toMatch(
        /^AWS4-HMAC-SHA256 Credential=AKIAFAKEFAKEFAKE\/20260102\/us-east-1\/ec2\/aws4_request, SignedHeaders=host;x-amz-date;x-amz-security-token, Signature=[0-9a-f]{64}$/
      );
      expect(sample.headers['x-amz-security-token']).toBe('fake-session');
      expect(JSON.stringify(c)).not.toContain('fake-secret-key');
    });

    it('computes the SigV4 signature the spec defines', async () => {
      aws.calls = [];
      await fetchProviderCatalog('aws', {
        credentials: { accessKeyId: 'AK', secretAccessKey: 'SK' },
        fetchImpl: aws,
        now,
      });
      const call = aws.calls.find((x) => x.url.includes('DescribeRegions'))!;
      const query = new URL(call.url).search.slice(1);
      const sha = (d: string) => createHash('sha256').update(d).digest('hex');
      const canonical = [
        'GET',
        '/',
        query,
        'host:ec2.us-east-1.amazonaws.com\nx-amz-date:20260102T030405Z\n',
        'host;x-amz-date',
        sha(''),
      ].join('\n');
      const scope = '20260102/us-east-1/ec2/aws4_request';
      const toSign = ['AWS4-HMAC-SHA256', '20260102T030405Z', scope, sha(canonical)].join('\n');
      let k: Buffer = createHmac('sha256', 'AWS4SK').update('20260102').digest();
      for (const p of ['us-east-1', 'ec2', 'aws4_request'])
        k = createHmac('sha256', k).update(p).digest();
      expect(call.headers.authorization).toContain(
        `Signature=${createHmac('sha256', k).update(toSign).digest('hex')}`
      );
    });

    it('falls back without keys and on an HTTP error', async () => {
      expect((await fetchProviderCatalog('aws', { fetchImpl: aws })).source).toBe('fallback');
      const denied: FetchLike = () =>
        Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({}) });
      const c = await fetchProviderCatalog('aws', { credentials: creds, fetchImpl: denied, now });
      expect(c.source).toBe('fallback');
      expect(c.fallbackReason).toBe('HTTP 403');
      expect(JSON.stringify(c)).not.toContain('fake-secret-key');
    });
  });

  describe('Azure (Entra)', () => {
    type Init = Parameters<FetchLike>[1];
    const tokenReply = (init: Init) => {
      expect(init.method).toBe('POST');
      expect(init.body).toContain('grant_type=client_credentials');
      return { access_token: 'entra-token' };
    };
    const locations = {
      value: [
        { name: 'eastus', displayName: 'East US', metadata: { regionType: 'Physical' } },
        { name: 'global', metadata: { regionType: 'Logical' } },
      ],
    };
    const skus = (url: string) => {
      expect(decodeURIComponent(url)).toContain("location eq 'westeurope'");
      return {
        value: [
          { resourceType: 'virtualMachines', name: 'Standard_B2ms' },
          { resourceType: 'disks', name: 'Premium_LRS' },
          {
            resourceType: 'virtualMachines',
            name: 'Standard_X',
            restrictions: [{ type: 'Location' }],
          },
        ],
      };
    };
    const armBody = (url: string): unknown => {
      if (url.includes('/locations?')) return locations;
      if (url.includes('/skus?')) return skus(url);
      if (url.includes('/publishers/Canonical/')) return [{ name: 'ubuntu-24_04-lts' }];
      return [{ name: 'debian-12' }];
    };
    const arm: FetchLike = (url, init) => {
      if (url.includes('login.microsoftonline.com')) return reply(tokenReply(init));
      expect(init.headers.authorization).toBe('Bearer entra-token');
      return reply(armBody(url));
    };
    const creds = {
      tenantId: 't',
      clientId: 'c',
      clientSecret: 'fake-client-secret',
      subscriptionId: 's',
    };

    it('exchanges client credentials and lists locations, VM SKUs and image offers', async () => {
      const c = await fetchProviderCatalog('azure', {
        credentials: creds,
        fetchImpl: arm,
        queryRegion: 'westeurope',
      });
      expect(c.source).toBe('live');
      expect(c.regions.map((r) => r.id)).toEqual(['eastus']);
      expect(c.sizes).toEqual([{ id: 'Standard_B2ms', regions: ['westeurope'] }]);
      expect(c.images.map((i) => i.id)).toEqual(['ubuntu-24_04-lts', 'debian-12']);
      expect(sizeOfferedInRegion('azure', 'Standard_B2ms', 'eastus', c)).toBe(false);
      expect(JSON.stringify(c)).not.toContain('fake-client-secret');
    });

    it('falls back when the image offers answer is not an array', async () => {
      const badOffers: FetchLike = (url, init) =>
        url.includes('/publishers/') ? reply({ value: [] }) : arm(url, init);
      const c = await fetchProviderCatalog('azure', {
        credentials: creds,
        fetchImpl: badOffers,
        queryRegion: 'westeurope',
      });
      expect(c.source).toBe('fallback');
    });

    it('accepts a ready access token and falls back without a subscription', async () => {
      const c = await fetchProviderCatalog('azure', {
        credentials: { token: 'entra-token', subscriptionId: 's' },
        fetchImpl: arm,
        queryRegion: 'westeurope',
      });
      expect(c.source).toBe('live');
      const f = await fetchProviderCatalog('azure', {
        credentials: { token: 'entra-token' },
        fetchImpl: arm,
      });
      expect(f.source).toBe('fallback');
    });
  });

  describe('typed field hints', () => {
    it('cover every registry provider outside the catalog and match its attrs', () => {
      const full = JSON.parse(
        readFileSync(
          new URL('../../../../cli/src/services/tofu/provider-registry.json', import.meta.url),
          'utf8'
        )
      ) as Record<string, { regionAttr: string; sizeAttr: string; imageAttr: string }>;
      const covered = new Set([
        'hetznercloud/hcloud',
        'digitalocean/digitalocean',
        'hashicorp/aws',
        'hashicorp/azurerm',
        'vultr/vultr',
        'linode/linode',
        'contabo/contabo',
      ]);
      const others = Object.keys(full)
        .filter((k) => !covered.has(k))
        .sort(compareCodeUnits);
      expect(Object.keys(PROVIDER_FIELD_HINTS).sort(compareCodeUnits)).toEqual(others);
      for (const k of others) {
        const hints = PROVIDER_FIELD_HINTS[k];
        expect(hints.region.attr).toBe(full[k].regionAttr);
        expect(hints.size.attr).toBe(full[k].sizeAttr);
        expect(hints.image.attr).toBe(full[k].imageAttr);
        for (const f of [hints.region, hints.size, hints.image])
          expect(f.hint.length).toBeGreaterThan(5);
      }
    });
  });
});
