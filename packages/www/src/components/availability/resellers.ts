/** The resellers of a country, from the public directory: it holds only partners that agreed to be listed there. */
export interface ResellerName {
  name: string;
  website: string | null;
}

export async function resellersIn(
  origin: string,
  country: string,
  fetchImpl: typeof fetch = fetch
): Promise<readonly ResellerName[] | 'failed'> {
  try {
    const query = new URLSearchParams({ country, service: 'resale' });
    const res = await fetchImpl(`${origin}/account/api/v1/partners/directory?${query}`);
    const { partners } = (await res.json()) as { partners?: ResellerName[] };
    if (!res.ok || !Array.isArray(partners)) return 'failed';
    return partners.map(({ name, website }) => ({ name, website }));
  } catch {
    return 'failed';
  }
}
