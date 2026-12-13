import { signGet } from './sigv4.js';
import type {
  CatalogCredentials,
  CatalogImage,
  CatalogRegion,
  CatalogSize,
  FetchLike,
} from './types.js';

const CANONICAL_OWNER = '099720109477';
const MAX_PAGES = 10;

function tags(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map((m) => m[1]);
}

/** The direct children of each `<item>` block named `parent`, as raw XML. */
function items(xml: string, parent: string): string[] {
  const m = xml.match(new RegExp(`<${parent}>([\\s\\S]*?)</${parent}>`));
  if (!m) return [];
  return m[1].split(/<item>/).slice(1);
}

export interface AwsContext {
  credentials: CatalogCredentials;
  fetchImpl: FetchLike;
  region: string;
  now: Date;
}

async function ec2(
  ctx: AwsContext,
  region: string,
  query: Record<string, string>
): Promise<string> {
  const { accessKeyId, secretAccessKey, sessionToken } = ctx.credentials;
  if (!accessKeyId || !secretAccessKey) throw new Error('access key and secret required');
  const signed = await signGet({
    host: `ec2.${region}.amazonaws.com`,
    region,
    service: 'ec2',
    query: { Version: '2016-11-15', ...query },
    accessKeyId,
    secretAccessKey,
    sessionToken,
    now: ctx.now,
  });
  const res = await ctx.fetchImpl(signed.url, {
    headers: { ...signed.headers, accept: 'text/xml' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.text) throw new Error('response has no text body');
  return res.text();
}

/** Region ids are availability-zone ids (the registry's regionAttr), listed per enabled region. */
export async function awsRegions(ctx: AwsContext): Promise<CatalogRegion[]> {
  const regionXml = await ec2(ctx, ctx.region, { Action: 'DescribeRegions' });
  const names = tags(regionXml, 'regionName');
  const zones = await Promise.all(
    names.map(async (name) => {
      const xml = await ec2(ctx, name, { Action: 'DescribeAvailabilityZones' });
      return items(xml, 'availabilityZoneInfo')
        .filter((z) => tags(z, 'zoneState')[0] === 'available')
        .map((z) => ({ id: tags(z, 'zoneName')[0], name: name }))
        .filter((z) => z.id);
    })
  );
  return zones.flat();
}

export async function awsSizes(ctx: AwsContext): Promise<CatalogSize[]> {
  const out: CatalogSize[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query: Record<string, string> = {
      Action: 'DescribeInstanceTypes',
      'Filter.1.Name': 'current-generation',
      'Filter.1.Value.1': 'true',
      MaxResults: '100',
    };
    if (token) query.NextToken = token;
    const xml = await ec2(ctx, ctx.region, query);
    for (const item of items(xml, 'instanceTypeSet')) {
      const id = tags(item, 'instanceType')[0];
      if (id) out.push({ id });
    }
    token = tags(xml.replace(/<instanceTypeSet>[\s\S]*<\/instanceTypeSet>/, ''), 'nextToken')[0];
    if (!token) break;
  }
  return out;
}

/** AMI ids exist per region, so these are the Canonical Ubuntu images of the queried region. */
export async function awsImages(ctx: AwsContext): Promise<CatalogImage[]> {
  const xml = await ec2(ctx, ctx.region, {
    Action: 'DescribeImages',
    'Owner.1': CANONICAL_OWNER,
    'Filter.1.Name': 'name',
    'Filter.1.Value.1': 'ubuntu/images/hvm-ssd-gp3/ubuntu-*-server-*',
    'Filter.2.Name': 'architecture',
    'Filter.2.Value.1': 'x86_64',
    'Filter.3.Name': 'state',
    'Filter.3.Value.1': 'available',
  });
  return items(xml, 'imagesSet')
    .map((i) => ({ id: tags(i, 'imageId')[0], name: tags(i, 'name')[0] }))
    .filter((i) => i.id)
    .sort((a, b) => (b.name ?? '').localeCompare(a.name ?? ''))
    .slice(0, 50);
}
