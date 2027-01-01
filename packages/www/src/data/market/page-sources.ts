import { BACKUP_SOURCES, read } from './page-sources-backup';
import type { Source } from './types';

/** The pages read for the solution, role and sector pages; part of SOURCES (sources.ts). */
export const PAGE_SOURCES = {
  ...BACKUP_SOURCES,
  'github-codespaces-about': read(
    'GitHub',
    'https://docs.github.com/en/codespaces/about-codespaces/what-are-codespaces',
    '2026-12-23'
  ),
  'github-codespaces-prebuilds': read(
    'GitHub',
    'https://docs.github.com/en/codespaces/prebuilding-your-codespaces/about-github-codespaces-prebuilds',
    '2026-12-23'
  ),
  'github-codespaces-deletion': read(
    'GitHub',
    'https://docs.github.com/en/codespaces/setting-your-user-preferences/configuring-automatic-deletion-of-your-codespaces',
    '2026-12-23'
  ),
  'github-codespaces-billing': read(
    'GitHub',
    'https://docs.github.com/en/billing/concepts/product-billing/github-codespaces',
    '2026-12-23',
    { agesFast: true }
  ),
  'coder-overview': read('Coder', 'https://coder.com/docs', '2026-12-23'),
  'coder-templates': read('Coder', 'https://coder.com/docs/templates', '2026-12-23'),
  'coder-prebuilds': read(
    'Coder',
    'https://coder.com/docs/templates/extending-templates/prebuilt-workspaces',
    '2026-12-23',
    { agesFast: true }
  ),
  'coder-scheduling': read(
    'Coder',
    'https://coder.com/docs/workspaces/workspace-scheduling',
    '2026-12-23'
  ),
  'coder-quickstart': read('Coder', 'https://coder.com/docs/get-started', '2026-12-23', {
    agesFast: true,
  }),
  'vercel-environments': read(
    'Vercel',
    'https://vercel.com/docs/deployments/environments',
    '2026-12-23',
    { agesFast: true }
  ),
  'vercel-previews': read('Vercel', 'https://vercel.com/i/ephemeral-environments', '2026-12-23', {
    agesFast: true,
  }),
  'vercel-byoc': read(
    'Vercel',
    'https://vercel.com/docs/networking/bring-your-own-cloud',
    '2026-12-23',
    { agesFast: true }
  ),
  'railway-environments': read('Railway', 'https://docs.railway.com/environments', '2026-12-23', {
    agesFast: true,
  }),
  'railway-deployments': read(
    'Railway',
    'https://docs.railway.com/deployments/reference',
    '2026-12-23'
  ),
  'railway-serverless': read(
    'Railway',
    'https://docs.railway.com/deployments/serverless',
    '2026-12-23',
    { agesFast: true }
  ),
  'railway-pr-costs': read(
    'Railway',
    'https://railway.com/features/pr-environments',
    '2026-12-23',
    { agesFast: true }
  ),
  'railway-infrastructure': read(
    'Railway',
    'https://docs.railway.com/platform/compare-to-northflank',
    '2026-12-23',
    { agesFast: true }
  ),
  'railway-pricing': read('Railway', 'https://railway.com/pricing', '2026-12-23', {
    agesFast: true,
  }),
  'railway-durations': read(
    'Railway',
    'https://docs.railway.com/deployments/troubleshooting/slow-deployments',
    '2026-12-23',
    { agesFast: true }
  ),
  'delphix-virtualization': read(
    'Perforce',
    'https://www.perforce.com/products/delphix/data-virtualization',
    '2026-12-23',
    { agesFast: true }
  ),
  'neon-branching': read('Neon', 'https://neon.com/docs/introduction/branching', '2026-12-23', {
    agesFast: true,
  }),
  'neon-workflow': read('Neon', 'https://neon.com/docs/get-started/workflow-primer', '2026-12-23', {
    agesFast: true,
  }),
  'pentera-core': read('Pentera', 'https://pentera.io/pentera-core/', '2026-12-23'),
  'pentera-automated': read(
    'Pentera',
    'https://pentera.io/solution/automated-pentesting/',
    '2026-12-23'
  ),
  nodezero: read('Horizon3.ai', 'https://horizon3.ai/nodezero/', '2026-12-23'),
  'aws-sovereign-cloud': read('AWS', 'https://www.aws.eu/', '2026-12-23', { agesFast: true }),
  'aws-sovereign-governance': read('AWS', 'https://www.aws.eu/governance/', '2026-12-23', {
    agesFast: true,
  }),
  'aws-sovereign-certifications': read(
    'AWS',
    'https://aws.amazon.com/blogs/security/aws-european-sovereign-cloud-achieves-first-compliance-milestone-soc-2-and-c5-reports-plus-seven-iso-certifications/',
    '2026-12-23',
    { agesFast: true }
  ),
  // The page fills its rates in the browser from Amazon's own price file; the rate read is US East (N. Virginia) and Frankfurt.
  'aws-s3-pricing': read('AWS', 'https://aws.amazon.com/s3/pricing/', '2026-12-23', {
    kind: 'vendor-price',
  }),
  'aws-ebs-initialization': read(
    'AWS',
    'https://docs.aws.amazon.com/ebs/latest/userguide/initalize-volume.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'aws-sovereign-outposts': read(
    'AWS',
    'https://aws.amazon.com/about-aws/whats-new/2026/11/aws-outposts-thf-european-sovereign/',
    '2026-12-23',
    { agesFast: true }
  ),
  'aws-sovereign-faq': read('AWS', 'https://www.aws.eu/faq/', '2026-12-23'),
  'aws-sovereign-windows': read(
    'AWS',
    'https://docs.aws.eu/ec2/latest/windows-ami-reference/windows-amis.html',
    '2026-12-23'
  ),
  'aws-backup-resources': read(
    'AWS',
    'https://docs.aws.amazon.com/aws-backup/latest/devguide/backup-feature-availability.html',
    '2026-12-23'
  ),
  'aws-leaving': read(
    'AWS',
    'https://aws.amazon.com/blogs/aws/free-data-transfer-out-to-internet-when-moving-out-of-aws/',
    '2026-12-23',
    { agesFast: true }
  ),
  'keepit-services': read('Keepit', 'https://www.keepit.com/', '2026-12-23'),
  'keepit-data-centers': read(
    'Keepit',
    'https://www.keepit.com/security/data-centers/',
    '2026-12-23',
    { agesFast: true }
  ),
  // The report as filed in Denmark, for the year to 30 September 2024.
  'keepit-annual-report': read(
    'Keepit',
    'https://regnskaber.cvrapi.dk/38860803/amNsb3VkczovLzAzL2Y1LzZjLzIzL2I2Lzc4MDMtNDBmMi1hMTAyLWZkM2M3YjY0YzAzOA.pdf',
    '2026-12-23',
    { agesFast: true }
  ),
  velero: read('Velero', 'https://velero.io/docs/', '2026-12-23'),
  'velero-migration': read('Velero', 'https://velero.io/docs/v1.19/migration-case/', '2026-12-23'),
  'cluster-api': read('Kubernetes', 'https://cluster-api.sigs.k8s.io/', '2026-12-23'),
  'cluster-api-move': read(
    'Kubernetes',
    'https://cluster-api.sigs.k8s.io/reference/clusterctl/commands/move',
    '2026-12-23'
  ),
  'ceph-rbd-mirroring': read(
    'Ceph',
    'https://docs.ceph.com/en/latest/rbd/rbd-mirroring/',
    '2026-12-23'
  ),
  'proxmox-ve': read(
    'Proxmox',
    'https://www.proxmox.com/en/products/proxmox-virtual-environment/overview',
    '2026-12-23',
    { agesFast: true }
  ),
  'proxmox-offline-keys': read(
    'Proxmox',
    'https://pom.proxmox.com/offline-keys.html',
    '2026-12-23'
  ),
  'delphix-files': read(
    'Delphix',
    'https://cd.delphix.com/docs/latest/getting-started-with-unstructured-files',
    '2026-12-23'
  ),
  'delphix-ebs': read(
    'Delphix',
    'https://cd.delphix.com/docs/13.0.0.0/provisioning-a-virtual-ebs-r12-2-instance',
    '2026-12-23'
  ),
  'delphix-sdk': read('Delphix', 'https://developer.delphix.com/', '2026-12-23', {
    agesFast: true,
  }),
  'rook-failover': read(
    'Rook',
    'https://rook.io/docs/rook/latest-release/Storage-Configuration/Block-Storage-RBD/rbd-async-disaster-recovery-failover-failback/',
    '2026-12-23'
  ),
  'aws-sovereign-owner': read(
    'Techzine',
    'https://www.techzine.com/blogs/infrastructure/137963/is-the-aws-european-sovereign-cloud-sovereign-enough/',
    '2026-12-23',
    { kind: 'press', agesFast: true }
  ),
} as const satisfies Record<string, Source>;
