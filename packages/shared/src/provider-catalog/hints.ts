export type HintedField = 'region' | 'size' | 'image';

export interface FieldHint {
  /** The OpenTofu attribute the value goes into (the registry's regionAttr, sizeAttr or imageAttr). */
  attr: string;
  /** A value that works, shown as the placeholder; empty when no single value generalizes, and the field then has no placeholder. */
  example: string;
  /** One line telling the user where to find the value. */
  hint: string;
}

export interface ProviderFieldHints {
  region: FieldHint;
  size: FieldHint;
  image: FieldHint;
}

type Row = [attr: string, example: string, hint: string];
const h = (region: Row, size: Row, image: Row): ProviderFieldHints => ({
  region: { attr: region[0], example: region[1], hint: region[2] },
  size: { attr: size[0], example: size[1], hint: size[2] },
  image: { attr: image[0], example: image[1], hint: image[2] },
});

/**
 * Typed fields with hints for the providers that have no live catalog client. Keyed by the registry's provider key;
 * the test pins every attr to the registry so a registry change cannot leave a stale hint.
 */
export const PROVIDER_FIELD_HINTS: Record<string, ProviderFieldHints> = {
  'aliyun/alicloud': h(
    ['availability_zone', 'cn-hangzhou-h', 'Zone id from the ECS console, region plus a letter'],
    ['instance_type', 'ecs.g6.large', 'ECS instance type name'],
    [
      'image_id',
      'ubuntu_24_04_x64_20G_alibase_20240101.vhd',
      'Public image id from the ECS console',
    ]
  ),
  'anexia-it/anxcloud': h(
    ['location_id', 'ANX04', 'Location id from the Anexia Engine'],
    ['memory', '8192', 'Memory in MB; CPU count is set separately'],
    ['template_id', '', 'Template id from the Anexia Engine']
  ),
  'bizflycloud/bizflycloud': h(
    ['availability_zone', 'HN1', 'HN1 or HCM1'],
    ['flavor_name', '2c_8g', 'Flavor name, cores then GB'],
    ['os_id', '', 'Image id from the Bizfly console']
  ),
  'bpg/proxmox': h(
    ['node_name', 'pve', 'Cluster node name shown in the Proxmox tree'],
    ['memory.0.dedicated', '8192', 'Memory in MB'],
    ['clone.0.vm_id', '', 'Numeric VM id of the template to clone']
  ),
  'brightbox/brightbox': h(
    ['zone', 'gb1-a', 'gb1-a or gb1-b'],
    ['type', '4gb.ssd', 'Server type handle'],
    ['image', '', 'Image id such as img-xxxxx']
  ),
  'cherryservers/cherryservers': h(
    ['region', 'eu_nord_1', 'Region slug from the Cherry Servers portal'],
    ['plan', 'cloud_vps_3', 'Plan slug'],
    ['image', 'ubuntu_24_04', 'Image slug']
  ),
  'civo/civo': h(
    ['region', 'nyc1', 'Civo region code'],
    ['size', 'g3.large', 'Instance size name'],
    ['disk_image', 'ubuntu-noble', 'Disk image name']
  ),
  'cloudscale-ch/cloudscale': h(
    ['zone_slug', 'rma1', 'Zone slug such as rma1 or lpg1'],
    ['flavor_slug', 'flex-8-4', 'Flavor slug, RAM GB then vCPUs'],
    ['image_slug', 'ubuntu-24.04', 'Image slug']
  ),
  'equinix/equinix': h(
    ['metro', 'da', 'Metro code such as da, ny or am'],
    ['plan', 'm3.small.x86', 'Server plan slug'],
    ['operating_system', 'ubuntu_24_04', 'Operating system slug']
  ),
  'exoscale/exoscale': h(
    ['zone', 'ch-gva-2', 'Zone name such as ch-gva-2 or de-fra-1'],
    ['type', 'standard.large', 'Instance type, family dot size'],
    ['template_id', '', 'Template id from the Exoscale portal']
  ),
  'glesys/glesys': h(
    ['datacenter', 'Stockholm', 'Data center name'],
    ['memory', '8192', 'Memory in MB; CPU, storage and bandwidth come from the defaults'],
    ['template', 'Ubuntu 24.04 LTS (Noble Numbat)', 'Template name as the GleSYS panel shows it']
  ),
  'hashicorp/google': h(
    ['zone', 'us-central1-a', 'Zone from the Compute Engine console'],
    ['machine_type', 'e2-standard-2', 'Machine type name'],
    [
      'boot_disk.0.initialize_params.0.image',
      'ubuntu-os-cloud/ubuntu-2404-lts',
      'Image family as project/family',
    ]
  ),
  'huaweicloud/huaweicloud': h(
    ['availability_zone', 'cn-north-4a', 'Availability zone from the ECS console'],
    ['flavor_id', 's6.large.2', 'Flavor id'],
    ['image_id', '', 'Image id from the IMS console']
  ),
  'IBM-Cloud/ibm': h(
    ['zone', 'us-south-1', 'VPC zone such as us-south-1'],
    ['profile', 'bx2-2x8', 'Instance profile name'],
    ['image', '', 'Image id from the VPC images list']
  ),
  'ionos-cloud/ionoscloud': h(
    ['availability_zone', 'ZONE_1', 'ZONE_1, ZONE_2 or AUTO'],
    ['cores', '2', 'Number of cores'],
    ['image_name', 'ubuntu:24.04', 'Image name or alias']
  ),
  'Kamatera/kamatera': h(
    ['datacenter_id', 'EU', 'Datacenter id such as EU, US-NY2 or IL'],
    ['cpu_cores', '2', 'Number of cores; RAM and CPU type are set separately'],
    ['image_id', '', 'Image id from the Kamatera console']
  ),
  kvm: h(
    ['region', '', 'Name of the ops host'],
    ['size', '', 'Size name defined on the ops host'],
    ['image', '', 'Base image name on the ops host']
  ),
  'oracle/oci': h(
    ['availability_domain', '', 'Availability domain name, for example Uocm:PHX-AD-1'],
    ['shape', 'VM.Standard.E4.Flex', 'Compute shape name'],
    ['source_details.0.source_id', '', 'Image OCID for the region']
  ),
  'ovh/ovh': h(
    ['region', 'GRA11', 'Public Cloud region such as GRA11 or SBG5'],
    ['flavor_id', '', 'Flavor id from the Public Cloud flavors list'],
    ['image_id', '', 'Image id from the Public Cloud images list']
  ),
  'scaleway/scaleway': h(
    ['zone', 'fr-par-1', 'Zone such as fr-par-1 or nl-ams-1'],
    ['type', 'DEV1-L', 'Commercial type'],
    ['image', 'ubuntu_noble', 'Image label or UUID']
  ),
  'serverscom/serverscom': h(
    ['region', 'NLD', 'Region code'],
    ['flavor', 'SSD.50', 'Flavor name'],
    ['image', 'Ubuntu 24.04-LTS 64-bit', 'Image name']
  ),
  'tencentcloudstack/tencentcloud': h(
    ['availability_zone', 'ap-guangzhou-3', 'Availability zone such as ap-guangzhou-3'],
    ['instance_type', 'S5.MEDIUM8', 'CVM instance type'],
    ['image_id', '', 'Image id such as img-xxxxxxxx']
  ),
  'UpCloudLtd/upcloud': h(
    ['zone', 'de-fra1', 'Zone such as de-fra1 or fi-hel1'],
    ['plan', '2xCPU-8GB', 'Plan name'],
    ['template.0.storage', 'Ubuntu Server 24.04 LTS (Noble Numbat)', 'Template name or UUID']
  ),
  'yandex-cloud/yandex': h(
    ['zone', 'ru-central1-a', 'Availability zone such as ru-central1-a'],
    ['platform_id', 'standard-v3', 'Platform id; cores and memory are set separately'],
    ['boot_disk.0.initialize_params.0.image_id', '', 'Image id from the Compute Cloud images list']
  ),
};

export function providerFieldHints(registryKey: string): ProviderFieldHints | undefined {
  return PROVIDER_FIELD_HINTS[registryKey];
}
