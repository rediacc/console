import type { Source } from './types';

/** A vendor's own page, with the day somebody last read it and found every statement that cites it. */
export const read = (
  publisher: string,
  url: string,
  checkedOn: string,
  more?: Partial<Pick<Source, 'kind' | 'recheckOn' | 'agesFast'>>
): Source => ({ url, publisher, kind: 'vendor-doc', checkedOn, ...more });

/** The pages of the backup products, for the solution, role and sector pages; part of PAGE_SOURCES (page-sources.ts). */
export const BACKUP_SOURCES = {
  'veeam-surebackup': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/recovery_verification_surebackup_job.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-virtual-lab': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/virtual_lab.html',
    '2026-12-23'
  ),
  'veeam-platforms': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/platform_support.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-requirements': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/system_requirements_backup_server.html',
    '2026-12-23'
  ),
  'veeam-cdp': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/cdp_replication.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-changed-blocks': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/changed_block_tracking.html',
    '2026-12-23'
  ),
  'veeam-gfs': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/gfs_retention_policy.html',
    '2026-12-23'
  ),
  'veeam-one-audit': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/one/userguide/backup_infrastructure_audit.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-kms': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/kms.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-encryption': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/data_encryption.html',
    '2026-12-23'
  ),
  kasten: read('Veeam', 'https://docs.kasten.io/latest/', '2026-12-23', { agesFast: true }),
  'kasten-migration': read('Veeam', 'https://docs.kasten.io/latest/usage/migration/', '2026-12-23'),
  'veeam-restore-targets': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/integration_restore_other_workloads.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-backup-copy': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/backup_copy.html',
    '2026-12-23'
  ),
  'veeam-password-encryption': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/encryption_hiw.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-kms-requirements': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/kms_requirements.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-passwords': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/password_manager.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-universal-cdp': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/universal_cdp.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-enterprise-manager': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/em/em_reports_audit.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-one-licenses': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/one/userguide/license_types.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-events': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/events/event_210_40210.html',
    '2026-12-23'
  ),
  'veeam-job-email': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/email_notification_settings.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-surebackup-reports': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/creating_surebackup_reports.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'veeam-network-encryption': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/vbr/userguide/enable_network_encryption.html',
    '2026-12-23'
  ),
  'veeam-one-reports': read(
    'Veeam',
    'https://helpcenter.veeam.com/docs/one/userguide/predefined_reports.html',
    '2026-12-23'
  ),
  'kasten-cluster-scoped': read(
    'Veeam',
    'https://docs.kasten.io/latest/usage/clusterscoped/',
    '2026-12-23'
  ),
  'rubrik-clusters': read(
    'Rubrik',
    'https://developer.rubrik.com/Rubrik-Security-Cloud-API/Data-Protection/Infrastructure/',
    '2026-12-23'
  ),
  // An older paper: www.rubrik.com and docs.rubrik.com refuse automated readings, so no newer page could be read.
  'rubrik-ransomware-paper': read(
    'Rubrik',
    'https://www.rubrik.com/content/dam/rubrik/en/resources/white-paper/rwp-recovering-fast-from-ransomware-attacks.pdf',
    '2026-12-23'
  ),
  'rubrik-vsphere-api': read(
    'Rubrik',
    'https://developer.rubrik.com/Rubrik-Security-Cloud-API/Data-Protection/Data-Center/VMware-vSphere/',
    '2026-12-23'
  ),
  // An older paper: www.rubrik.com and docs.rubrik.com refuse automated readings, so no newer page could be read.
  'rubrik-vsphere-paper': read(
    'Rubrik',
    'https://www.rubrik.com/content/dam/rubrik/en/resources/white-paper/ra-rubrik-vmware-vsphere.pdf',
    '2026-12-23',
    { agesFast: true }
  ),
  'rubrik-reports': read(
    'Rubrik',
    'https://developer.rubrik.com/Rubrik-Security-Cloud-API/Observability/Reports/',
    '2026-12-23'
  ),
  'rubrik-events': read(
    'Rubrik',
    'https://developer.rubrik.com/Rubrik-Security-Cloud-API/Observability/Events/',
    '2026-12-23'
  ),
  // An older paper: www.rubrik.com and docs.rubrik.com refuse automated readings, so no newer page could be read.
  'rubrik-security-sheet': read(
    'Rubrik',
    'https://www.rubrik.com/content/dam/rubrik/en/resources/data-sheet/cust-cdm-data-digital-letter.pdf',
    '2026-12-23',
    { agesFast: true }
  ),
  'rubrik-recovery-plans': read(
    'Rubrik',
    'https://www.rubrik.com/content/dam/rubrik/en/resources/data-sheet/ds-rsc-for-nutanix.pdf',
    '2026-12-23',
    { agesFast: true }
  ),
  'rubrik-user-audit': read(
    'Rubrik',
    'https://developer.rubrik.com/Rubrik-Security-Cloud-API/API-Reference/types/objects/UserAudit/',
    '2026-12-23'
  ),
  'commvault-servers': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/server_installations.html',
    '2026-12-23'
  ),
  'commvault-worm': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/configuring_compliance_lock_02.html',
    '2026-12-23'
  ),
  'commvault-live-mount': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/running_virtual_machine_using_live_mount.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-cleanroom': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/cleanroom_recovery.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-validation': read(
    'Commvault',
    'https://documentation.commvault.com/11.40/software/application_validation_for_vmware_vms.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-plans': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/configurations_for_rpo.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-retention': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/extended_retention_rules_01.html',
    '2026-12-23'
  ),
  'commvault-conversion': read(
    'Commvault',
    'https://documentation.commvault.com/saas/cross_hypervisor_restores_vm_conversion.html',
    '2026-12-23'
  ),
  'commvault-audit': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/audit_trail_report_01.html',
    '2026-12-23'
  ),
  'commvault-keys': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/third_party_key_management.html',
    '2026-12-23'
  ),
  'commvault-key-rotation': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/rotating_master_keys_in_commcell_environment_01.html',
    '2026-12-23'
  ),
  'commvault-algorithms': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/supported_algorithms_for_software_encryption.html',
    '2026-12-23'
  ),
  'commvault-network': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/enabling_encryption_in_commcell.html',
    '2026-12-23'
  ),
  'commvault-restore': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/restore_vmware_vsphere_data_full_vms_files_or_disk_files.html',
    '2026-12-23'
  ),
  'commvault-zerto': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/configuring_continuous_replication_for_vms_using_hpe_zerto.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-auto-recovery': read(
    'Commvault',
    'https://www.commvault.com/capabilities/auto-recovery',
    '2026-12-23',
    { agesFast: true }
  ),
  'commvault-audit-trail': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/software/viewing_audit_trail.html',
    '2026-12-23'
  ),
  'commvault-verification': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/data_verification.html',
    '2026-12-23'
  ),
  'commvault-alerts': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/alerts_and_notifications_predefined_alerts.html',
    '2026-12-23'
  ),
  'commvault-packages': read('Commvault', 'https://www.commvault.com/packaging', '2026-12-23', {
    agesFast: true,
  }),
  'commvault-compliance': read(
    'Commvault',
    'https://documentation.commvault.com/11.44/commcell-console/data_retention_forecast_and_compliance_report_overview.html',
    '2026-12-23'
  ),
  'druva-immutability': read(
    'Druva',
    'https://www.druva.com/learning-center/resources/solution-briefs/solution-brief-druva-immutability',
    '2026-12-23'
  ),
  'druva-instant-restore': read(
    'Druva',
    'https://help.druva.com/en/articles/8651153-restore-vmware-virtual-machines-instantly',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-recovery-points': read(
    'Druva',
    'https://help.druva.com/en/articles/8651296-recovery-points-that-you-can-restore',
    '2026-12-23'
  ),
  'druva-policies': read(
    'Druva',
    'https://help.druva.com/en/articles/8651162-how-to-manage-backup-policy-for-vmware-virtual-machines',
    '2026-12-23'
  ),
  'druva-audit': read(
    'Druva',
    'https://help.druva.com/en/articles/8651781-introduction-to-admin-audit-trails',
    '2026-12-23'
  ),
  'druva-multi-cloud': read(
    'Druva',
    'https://www.druva.com/use-cases/multi-cloud-environments',
    '2026-12-23'
  ),
  'druva-incremental': read(
    'Druva',
    'https://help.druva.com/en/articles/12158018-first-backup-vs-incremental-backups',
    '2026-12-23'
  ),
  'druva-alerts': read(
    'Druva',
    'https://help.druva.com/en/articles/8651754-about-alerts-for-enterprise-workloads',
    '2026-12-23'
  ),
  'druva-key-management': read(
    'Druva',
    'https://help.druva.com/en/articles/8702841-enterprise-key-management-byok',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-key-rotation': read(
    'Druva',
    'https://help.druva.com/en/articles/11991131-manage-encryption-for-amazon-s3-buckets',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-encryption': read(
    'Druva',
    'https://help.druva.com/en/articles/10021963-how-druva-encrypts-data-for-insync-m365-and-phoenix-workloads',
    '2026-12-23'
  ),
  'druva-data-lock': read(
    'Druva',
    'https://help.druva.com/en/articles/8651721-data-lock-for-preventing-malicious-or-accidental-deletion-of-recovery-points-in-enterprise-workloads',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-vmware-faq': read(
    'Druva',
    'https://help.druva.com/en/articles/8819902-vmware-faqs',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-runbooks': read(
    'Druva',
    'https://help.druva.com/en/articles/13482791-get-started-with-recovery-runbooks',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-azure-keys': read(
    'Druva',
    'https://help.druva.com/en/articles/8651700-azure-virtual-machines-architecture',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-cloud-keys': read(
    'Druva',
    'https://help.druva.com/en/articles/8367738-configure-cloud-key-management',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-platform': read(
    'Druva',
    'https://www.druva.com/products/resilience-cloud/platform-overview',
    '2026-12-23'
  ),
  'druva-plans': read(
    'Druva',
    'https://www.druva.com/content/dam/druvaincprogram/collateral/solution-briefs/druva-plans-pricing.pdf',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-noncompliant-files': read(
    'Druva',
    'https://help.druva.com/en/articles/9219535-non-compliant-file-report',
    '2026-12-23'
  ),
  'druva-aws-recovery': read(
    'Druva',
    'https://help.druva.com/en/articles/8651935-automated-disaster-recovery-workflow',
    '2026-12-23',
    { agesFast: true }
  ),
  'druva-failover': read(
    'Druva',
    'https://help.druva.com/en/articles/8651262-manage-disaster-recovery-failover',
    '2026-12-23'
  ),
  'druva-recovery-plan': read(
    'Druva',
    'https://help.druva.com/en/articles/13482857-scheduled-recovery-testing-plan',
    '2026-12-23',
    { agesFast: true }
  ),
  'zerto-overview': read(
    'HPE',
    'https://support.hpe.com/hpesc/public/docDisplay?docId=Admin.VC.HTML.10.10_en_us&page=How_Zerto_Recovery_Works.html',
    '2026-12-23',
    { agesFast: true }
  ),
  'zerto-failover-test': read(
    'HPE',
    'https://support.hpe.com/hpesc/public/docDisplay?docId=Admin.VC.HTML.10.10_en_us&page=The_Test_Failover_Process.html',
    '2026-12-23'
  ),
  'zerto-reports': read(
    'HPE',
    'https://support.hpe.com/hpesc/public/docDisplay?docId=Admin.VC.HTML.10.10_en_us&page=Recovery_Reports.html',
    '2026-12-23'
  ),
  'zerto-aws': read(
    'HPE',
    'https://support.hpe.com/hpesc/public/docDisplay?docId=Admin.VC.HTML.10.10_en_us&page=Recovery_to_AWS.html',
    '2026-12-23'
  ),
  // The last QuickSpecs under the older product number (28 July 2025); HPE's page under the new one did not answer.
  'zerto-quickspecs': read(
    'HPE',
    'https://assets.ext.hpe.com/is/content/hpedam/a00006013enw',
    '2026-12-23',
    { agesFast: true }
  ),
  'zerto-recovery-flows': read(
    'HPE',
    'https://support.hpe.com/hpesc/public/docDisplay?docId=Admin.VC.HTML.10.10_en_us&page=Overview_of_Recovery_Flows.html',
    '2026-12-23'
  ),
} as const satisfies Record<string, Source>;
