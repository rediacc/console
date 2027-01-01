/**
 * The public register page of the contracting entity. The Estonian register has an address that can be built from
 * the number and the name; without one the page shows the register and the number and no link.
 */
export function registerEntryUrlOf(entity: {
  legalName: string;
  countryCode: string;
  registryCode?: string;
}): string | undefined {
  if (entity.countryCode !== 'EE' || !entity.registryCode) return undefined;
  const name = encodeURIComponent(entity.legalName.replace(/\s+/g, '-'));
  return `https://ariregister.rik.ee/eng/company/${entity.registryCode}/${name}`;
}
