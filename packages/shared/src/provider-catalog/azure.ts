import type {
  CatalogCredentials,
  CatalogImage,
  CatalogRegion,
  CatalogSize,
  FetchLike,
} from './types.js';

const ARM = 'https://management.azure.com';
const IMAGE_PUBLISHERS = ['Canonical', 'Debian'] as const;

export interface AzureContext {
  credentials: CatalogCredentials;
  fetchImpl: FetchLike;
  location: string;
}

async function getJson(ctx: AzureContext, bearer: string, url: string): Promise<unknown> {
  const res = await ctx.fetchImpl(url, {
    headers: { accept: 'application/json', authorization: `Bearer ${bearer}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Entra access token: the supplied one, or a client-credentials exchange. */
export async function azureToken(ctx: AzureContext): Promise<string> {
  const c = ctx.credentials;
  if (c.token) return c.token;
  if (!c.tenantId || !c.clientId || !c.clientSecret)
    throw new Error('access token or client credentials required');
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: c.clientId,
    client_secret: c.clientSecret,
    scope: `${ARM}/.default`,
  }).toString();
  const res = await ctx.fetchImpl(
    `https://login.microsoftonline.com/${encodeURIComponent(c.tenantId)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body,
    }
  );
  if (!res.ok) throw new Error(`token HTTP ${res.status}`);
  const token = ((await res.json()) as { access_token?: string }).access_token;
  if (!token) throw new Error('token response without access_token');
  return token;
}

function arr(body: unknown, key = 'value'): Array<Record<string, unknown>> {
  const v = (body as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(v)) throw new Error('unexpected response shape');
  return v as Array<Record<string, unknown>>;
}

export async function azureLists(ctx: AzureContext): Promise<{
  regions: CatalogRegion[];
  sizes: CatalogSize[];
  images: CatalogImage[];
}> {
  const sub = ctx.credentials.subscriptionId;
  if (!sub) throw new Error('subscription id required');
  const token = await azureToken(ctx);
  const loc = ctx.location;
  const s = encodeURIComponent(sub);
  const regions = arr(
    await getJson(ctx, token, `${ARM}/subscriptions/${s}/locations?api-version=2022-12-01`)
  )
    .filter((l) => (l.metadata as { regionType?: string } | undefined)?.regionType !== 'Logical')
    .map((l) => ({ id: String(l.name), name: l.displayName ? String(l.displayName) : undefined }));
  const filter = encodeURIComponent(`location eq '${loc}'`);
  const skus = arr(
    await getJson(
      ctx,
      token,
      `${ARM}/subscriptions/${s}/providers/Microsoft.Compute/skus?api-version=2021-07-01&$filter=${filter}`
    )
  );
  // Sizes are read for one location, so each is offered there; a SKU the subscription cannot use there is dropped.
  const sizes: CatalogSize[] = skus
    .filter(
      (k) =>
        k.resourceType === 'virtualMachines' &&
        !(
          Array.isArray(k.restrictions) &&
          k.restrictions.some((r: { type?: string }) => r.type === 'Location')
        )
    )
    .map((k) => ({ id: String(k.name), regions: [loc] }));
  // imageAttr is the offer, found by walking publisher then offer.
  const images: CatalogImage[] = [];
  for (const publisher of IMAGE_PUBLISHERS) {
    const offers = await getJson(
      ctx,
      token,
      `${ARM}/subscriptions/${s}/providers/Microsoft.Compute/locations/${encodeURIComponent(loc)}/publishers/${publisher}/artifacttypes/vmimage/offers?api-version=2024-03-01`
    );
    // This endpoint answers with a bare array, not the {value: [...]} envelope arr() reads.
    if (!Array.isArray(offers)) throw new Error('unexpected response shape');
    for (const o of offers as Array<{ name?: string }>)
      if (o.name) images.push({ id: o.name, name: `${publisher} ${o.name}` });
  }
  return { regions, sizes, images };
}
