/**
 * The 17 repositories of the 2026-11-30 assistant session on the hostinger machine page, rebuilt in
 * the shape `rdc repo list --output json` and `rdc machine status --repositories` print, so a test
 * can replay that session's payload sizes (a 43 KB repo list) without the machine.
 */

interface RepoSeed {
  name: string;
  guid: string;
  sizeGb: number;
  mounted: boolean;
  running: boolean;
  containers: number;
  grand?: string;
  usePercent?: string;
}

const MAUTIC = '03ee0999-48ae-4069-aca9-0d9fdb01aa8b';
const MAIL = '24effd58-fbcf-4fad-b535-8eeddd1f7b7b';
const NEXTCLOUD = 'af3978a0-9c9a-4608-ab28-766e6dfe1fb5';
const ERPNEXT = '6c7ee0e9-9d81-4ac7-8cbb-8a0097a85bac';

export const HOSTINGER_REPOS: readonly RepoSeed[] = [
  {
    name: 'mautic',
    guid: MAUTIC,
    sizeGb: 12,
    mounted: true,
    running: true,
    containers: 4,
    usePercent: '50%',
  },
  {
    name: 'nextcloud:pre-cve-20261120',
    guid: '0f88e788-361e-4336-8d69-b63167439328',
    sizeGb: 32,
    mounted: false,
    running: false,
    containers: 0,
    grand: NEXTCLOUD,
  },
  {
    name: 'mail:pre-cve-20261120',
    guid: '126af1c9-4f6b-4e52-8a81-692267984815',
    sizeGb: 6,
    mounted: false,
    running: false,
    containers: 0,
    grand: MAIL,
  },
  {
    name: 'ops',
    guid: '152807f6-7a23-4341-8f57-b8a8cb38c017',
    sizeGb: 1,
    mounted: true,
    running: false,
    containers: 0,
    usePercent: '0%',
  },
  {
    name: 'demo-heartbeat',
    guid: '1b8e6a28-b91f-4e0d-be9d-09768fb42274',
    sizeGb: 2,
    mounted: false,
    running: false,
    containers: 0,
  },
  {
    name: 'mail',
    guid: MAIL,
    sizeGb: 6,
    mounted: true,
    running: true,
    containers: 2,
    usePercent: '72%',
  },
  {
    name: 'hermes',
    guid: '288283f9-7614-439a-b885-632cf18f6e70',
    sizeGb: 32,
    mounted: true,
    running: false,
    containers: 0,
    usePercent: '20%',
  },
  {
    name: 'wiki',
    guid: '2fc4bea2-1111-4111-8111-111111111111',
    sizeGb: 8,
    mounted: true,
    running: true,
    containers: 3,
    usePercent: '33%',
  },
  {
    name: 'monitoring',
    guid: '34dc6da3-2222-4222-8222-222222222222',
    sizeGb: 16,
    mounted: true,
    running: true,
    containers: 5,
    usePercent: '41%',
  },
  {
    name: 'erpnext',
    guid: ERPNEXT,
    sizeGb: 20,
    mounted: true,
    running: true,
    containers: 6,
    usePercent: '64%',
  },
  {
    name: 'mail:pre-upgrade',
    guid: '6ebfb5ba-d2fd-4bd1-a334-0507906a2eb3',
    sizeGb: 6,
    mounted: false,
    running: false,
    containers: 0,
    grand: MAIL,
  },
  {
    name: 'mautic:pre-cve-20261120',
    guid: '85d888fb-8980-4286-b091-2306fee6f0f0',
    sizeGb: 8,
    mounted: false,
    running: false,
    containers: 0,
    grand: MAUTIC,
  },
  {
    name: 'gitlab',
    guid: 'aa533705-eebe-4124-8274-b7010868079a',
    sizeGb: 26,
    mounted: true,
    running: true,
    containers: 1,
    usePercent: '58%',
  },
  {
    name: 'nextcloud',
    guid: NEXTCLOUD,
    sizeGb: 32,
    mounted: true,
    running: true,
    containers: 9,
    usePercent: '71%',
  },
  {
    name: 'demo-stackoverflow',
    guid: 'db315abd-e300-47e4-bbb6-c383d6defe81',
    sizeGb: 128,
    mounted: true,
    running: true,
    containers: 2,
    usePercent: '16%',
  },
  {
    name: 'erpnext:pre-cve-20261120',
    guid: 'e0001197-f0d3-4d6b-a8a6-8bac372b58d4',
    sizeGb: 20,
    mounted: false,
    running: false,
    containers: 0,
    grand: ERPNEXT,
  },
  {
    name: 'miscellaneous',
    guid: 'f295c2d9-783c-47b1-b185-d6f3b65b3cb4',
    sizeGb: 48,
    mounted: true,
    running: false,
    containers: 0,
    usePercent: '55%',
  },
];

/** One repository object as renet reports it, every field the real output carries. */
function repoObject(seed: RepoSeed, index: number): Record<string, unknown> {
  const bytes = seed.sizeGb * 1024 ** 3;
  return {
    ...(seed.usePercent
      ? {
          disk_space: {
            total: `${seed.sizeGb - 0.6}G`,
            used: '4.2G',
            available: '1.4G',
            use_percent: seed.usePercent,
          },
        }
      : {}),
    image_path: `/data/repositories/${seed.guid}`,
    size_human: `${seed.sizeGb}.0 GB`,
    volume_status: seed.mounted ? 'safe' : 'none',
    modified_human: '2026-11-30 03:53:29',
    name: seed.name,
    mount_path: `/data/mounts/${seed.guid}`,
    external_volume_names: seed.grand ? [] : null,
    total_volumes: seed.containers * 4,
    size: bytes,
    container_count: seed.containers,
    internal_volumes: seed.containers * 4,
    external_volumes: 0,
    modified: 1796010809 - index,
    service_count: 0,
    accessible: seed.mounted || !seed.grand,
    docker_running: seed.mounted,
    containers_running: seed.running,
    has_rediaccfile: !seed.grand,
    mounted: seed.mounted,
    has_services: false,
    systemd_installed: seed.name === 'miscellaneous',
    autostart: seed.mounted,
    ...(seed.grand
      ? { is_fork: true, grand_guid: seed.grand }
      : { network_id: 2816 + index * 64, repo_name: `${seed.name}:latest` }),
    ...(seed.mounted
      ? {
          resources: {
            memory_current: 532770816 + index * 1000,
            memory_max: 0,
            memory_high: 0,
            oom_kills: 0,
            cpu_max: 'max 100000',
            cpu_usage_usec: 55587082124 + index,
            io_max: '',
            pids_current: 39,
            pids_max: 0,
            ram_used: 0,
            ram_size: 0,
          },
        }
      : {}),
    guid: seed.guid,
    name_source: 'config',
  };
}

/** `rdc repo list --output json` on hostinger, pretty-printed as the CLI prints it. */
export function repoListOutput(): string {
  return JSON.stringify(
    {
      success: true,
      command: 'repo list',
      data: HOSTINGER_REPOS.map(repoObject),
      errors: null,
      warnings: [],
      metrics: { duration_ms: 4931, operation_duration_ms: 815 },
    },
    null,
    2
  );
}

/** `rdc machine status hostinger --repositories --output json`: the repositories plus the machine's backup and datastore sections. */
export function machineReposOutput(): string {
  const backups = Object.fromEntries(
    HOSTINGER_REPOS.map((seed) => [
      seed.guid,
      {
        last_success: '2026-11-30T03:00:00Z',
        verified: true,
        rpo_seconds: seed.name === 'mail' ? 300 : 86400,
        stale: false,
      },
    ])
  );
  return JSON.stringify(
    {
      success: true,
      command: 'machine status',
      data: {
        machine: { name: 'hostinger', uptime: '41 days', kernel: '6.8.0-49-generic' },
        repositories: HOSTINGER_REPOS.map(repoObject),
        backups,
        datastore: {
          use_percent: '62%',
          free: '134G',
          last_scrub: '2026-11-29T02:00:00Z',
          scrub_errors: 0,
        },
      },
      errors: null,
      warnings: [],
      metrics: { duration_ms: 6120 },
    },
    null,
    2
  );
}
