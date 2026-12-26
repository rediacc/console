import type { CatalogProvider, ProviderCatalog } from './types.js';

const r = (...ids: string[]) => ids.map((id) => ({ id }));

/** Built-in lists, used when the network or the credentials are missing. Ids match the registry's regionAttr, sizeAttr and imageAttr. */
export const FALLBACK_CATALOGS: Record<CatalogProvider, ProviderCatalog> = {
  hetzner: {
    provider: 'hetzner',
    source: 'fallback',
    regions: r('fsn1', 'nbg1', 'hel1', 'ash', 'hil', 'sin'),
    sizes: r('cx22', 'cx32', 'cx42', 'cx52', 'cpx21', 'cpx31'),
    images: r('ubuntu-24.04', 'ubuntu-22.04', 'debian-12'),
  },
  digitalocean: {
    provider: 'digitalocean',
    source: 'fallback',
    regions: r('nyc1', 'nyc3', 'sfo3', 'ams3', 'fra1', 'lon1', 'sgp1', 'blr1', 'syd1', 'tor1'),
    sizes: r('s-1vcpu-2gb', 's-2vcpu-4gb', 's-2vcpu-8gb', 's-4vcpu-8gb'),
    images: r('ubuntu-24-04-x64', 'ubuntu-22-04-x64', 'debian-12-x64'),
  },
  aws: {
    provider: 'aws',
    source: 'fallback',
    regions: r(
      'us-east-1a',
      'us-east-2a',
      'us-west-2a',
      'eu-west-1a',
      'eu-central-1a',
      'ap-southeast-1a'
    ),
    sizes: r('t3.medium', 't3.large', 't3.xlarge', 'm5.large', 'm5.xlarge'),
    // AMI ids are region-specific, so no image fallback can be correct.
    images: [],
  },
  azure: {
    provider: 'azure',
    source: 'fallback',
    regions: r('eastus', 'eastus2', 'westus2', 'westeurope', 'northeurope', 'southeastasia'),
    sizes: r('Standard_B2ms', 'Standard_B4ms', 'Standard_D2s_v5', 'Standard_D4s_v5'),
    images: r('ubuntu-24_04-lts', '0001-com-ubuntu-server-jammy'),
  },
  vultr: {
    provider: 'vultr',
    source: 'fallback',
    regions: r('ewr', 'ord', 'lax', 'ams', 'fra', 'lhr', 'sgp', 'nrt'),
    sizes: r('vc2-1c-2gb', 'vc2-2c-4gb', 'vc2-2c-8gb', 'vc2-4c-8gb'),
    images: r('2284', '1743'),
  },
  linode: {
    provider: 'linode',
    source: 'fallback',
    regions: r('us-east', 'us-west', 'us-central', 'eu-west', 'eu-central', 'ap-south'),
    sizes: r('g6-standard-1', 'g6-standard-2', 'g6-standard-4', 'g6-standard-6'),
    images: r('linode/ubuntu24.04', 'linode/ubuntu22.04', 'linode/debian12'),
  },
  contabo: {
    provider: 'contabo',
    source: 'fallback',
    regions: r('EU', 'US-central', 'US-east', 'US-west', 'SIN', 'UK', 'AUS', 'JPN', 'IND'),
    sizes: r('V45', 'V46', 'V47', 'V153'),
    images: [],
  },
};
