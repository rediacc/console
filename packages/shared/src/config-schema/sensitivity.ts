/**
 * Per-field sensitivity registry.
 *
 * Declarative source-of-truth for every sensitive (or explicitly public) field
 * path in the config schema, keyed by JSON Pointer (RFC 6901) template.
 * Template segments may be `*` to match any record key or array index.
 *
 * Consumed by:
 *   - packages/cli/src/config-schema/walker.ts (walkSensitive, pathsToCommit) + packages/cli/src/schema/fingerprint.ts (redactClone, digestForPointer)
 *   - packages/cli/src/services/mutation-gate.ts — which paths require --current knowledge
 *   - packages/cli/src/services/resource-state.ts — which paths encrypt at rest
 *   - packages/shared/src/config-crypto/commitments.ts — which paths commit to the server envelope
 *
 * Invariant: every primitive leaf in schemas.ts MUST resolve to a template
 * entry here (exact, wildcard, or a registered ancestor container), except the
 * envelope fields the coverage gate explicitly excludes (schemaVersion, id,
 * version, encryption) and the local-only `policy` ceiling a remote config
 * refuses (coverage.ts LOCAL_ONLY_EXCLUSIONS). The CI gate `check:ci-schema-coverage`
 * (scripts/gates/check-schema-coverage.ts) walks RdcConfigSchema and fails closed on
 * any Zod leaf introduced without a registry entry — and on any registry entry
 * whose template no longer matches a schema node (stale residue).
 *
 * Convention: prefer one entry per template. Use `*` wildcards freely; the
 * walker expands them against live config values at lookup time.
 */

type SensitivityKind =
  | 'secret' // tokens, API keys, passwords — encrypt-at-rest
  | 'credential' // SSH keys, passphrases, certificates — encrypt-at-rest
  | 'pii' // emails, IPs, usernames — redact but don't encrypt
  | 'identifier' // UUIDs, store/config IDs — capability-bearing, redact from agents
  | 'public'; // explicitly non-sensitive; excluded from commitments + redaction

export interface SensitivityMeta {
  kind: SensitivityKind;
  /** String shown in place of the real value. Default: `<redacted:{kind}>`. */
  redactAs?: string;
  /** Include in server-side field-commitment envelope. Default: true for non-public. */
  commit?: boolean;
  /** Seal this value in the local file whenever the config is sealed (any encryption.mode but 'plaintext'). Default: true for secret/credential. */
  encryptAtRest?: boolean;
}

export type PointerTemplate = string;

/** Default-fill derived fields based on kind. */
function withDefaults(meta: SensitivityMeta): Required<SensitivityMeta> {
  return {
    kind: meta.kind,
    redactAs: meta.redactAs ?? `<redacted:${meta.kind}>`,
    commit: meta.commit ?? meta.kind !== 'public',
    encryptAtRest: meta.encryptAtRest ?? (meta.kind === 'secret' || meta.kind === 'credential'),
  };
}

/**
 * Raw sensitivity declarations. Converted to a fully-populated Map below.
 *
 * Order: grouped by top-level section in the order they appear in RdcConfig v2.
 */
const RAW_REGISTRY: Record<PointerTemplate, SensitivityMeta> = {
  // ── Account ──────────────────────────────────────────────────────────────
  '/account/userEmail': { kind: 'pii' },
  // Login fields: device-local (DEVICE_LOCAL_POINTERS below), so never carried and never committed.
  '/account/accountServer': { kind: 'identifier', commit: false },
  '/account/e2ePublicKey': { kind: 'public' }, // public half of server keypair by construction
  '/account/updateChannel': { kind: 'public' },
  '/account/releasesUrl': { kind: 'identifier' }, // on-prem endpoint, mirror accountServer
  // Retired cloud-adapter residue (R2-F9): the v2→v3 migration strips team and region and nothing repopulates them. Registered public so the coverage gate stays strict until P4 deletes the fields with the dead command surface.
  '/account/team': { kind: 'public' },
  '/account/region': { kind: 'public' },

  // ── Defaults ─────────────────────────────────────────────────────────────
  '/defaults/universalUser': { kind: 'pii' },
  // Operator preferences: UI language, default datastore sizing, prune grace.
  '/defaults/language': { kind: 'public' },
  '/defaults/datastoreSize': { kind: 'public' },
  '/defaults/pruneGraceDays': { kind: 'public' },
  // Retired residue (R2-F9), same story as /account/team above.
  '/defaults/machine': { kind: 'public' },

  // ── Credentials ──────────────────────────────────────────────────────────
  '/credentials/ssh/privateKey': { kind: 'credential' },
  // Public half of the keypair, shareable by construction — mirrors /resources/repositories/*/tags/*/sshPublicKey.
  '/credentials/ssh/publicKey': { kind: 'public' },
  '/credentials/ssh/knownHosts': { kind: 'pii' },
  '/credentials/cfDnsApiToken': { kind: 'secret' },
  // The delete key of a backup store of the customer's own: it can delete backups, so the whole entry is secret, the key id too. The account server never gets it (services/backup-store-registry.ts there seals another key, one that cannot delete).
  '/credentials/backupStores/*/accessKeyId': { kind: 'secret' },
  '/credentials/backupStores/*/secretAccessKey': { kind: 'secret' },
  '/credentials/backupStores/*/apiToken': { kind: 'secret' },

  // ── Access (SSH keys rdc installs on machines, with their source ranges) ── One committed value for the whole subtree: the threat is a push that quietly rewrites who may log in from where (adds a key, widens a range), so ANY edit changes the commitment and a push made without knowing the current value is rejected.
  '/access': { kind: 'identifier' },

  // ── Console recipes (PLAN-console-command-line.md D7) ── One committed value for every recipe: a recipe is a list of commands the console runs, so a push that rewrites one without knowing the current value is rejected, as for /access.
  '/console/recipes': { kind: 'identifier' },

  // ── AI provider profiles (PLAN-console-ai-providers.md D2) ── The key and every header value are secrets (a header can carry the auth, as `cf-aig-authorization` does on a Cloudflare AI Gateway BYOK profile): encrypted at rest, and each one committed, so a push that rewrites one without knowing its current value is rejected. The rest of a profile and the default's name are public.
  '/ai/providers/*/key': { kind: 'secret' },
  '/ai/providers/*/headers/*': { kind: 'secret' },
  '/ai/providers/*/format': { kind: 'public' },
  '/ai/providers/*/baseURL': { kind: 'public' },
  '/ai/providers/*/authScheme': { kind: 'public' },
  '/ai/providers/*/model': { kind: 'public' },
  '/ai/providers/*/judgeModel': { kind: 'public' },
  '/ai/providers/*/maxOutputTokens': { kind: 'public' },
  '/ai/providers/*/contextTokens': { kind: 'public' },
  '/ai/providers/*/effort': { kind: 'public' },
  '/ai/providers/*/capabilities/tools': { kind: 'public' },
  '/ai/providers/*/capabilities/streaming': { kind: 'public' },
  '/ai/providers/*/capabilities/parallelToolCalls': { kind: 'public' },
  '/ai/providers/*/capabilities/vision': { kind: 'public' },
  '/ai/providers/*/preset': { kind: 'public' },
  '/ai/providers/*/byokOnly': { kind: 'public' },
  '/ai/default': { kind: 'public' },
  // The verifier is what the CLI uses to CHECK the master password BEFORE any decryption can happen. Encrypting it under the password it verifies is a bootstrapping deadlock, so it is stored in the clear by explicit override (spec 04 §2.3 [P0-DECIDED]). It is a verifier, not a recoverable secret.
  //
  // commit:false because it is HOST-LOCAL to the master-password at-rest mode and must never enter the remote config envelope. A remote config is stored under the CEK, not a master password, so the verifier is meaningless there — and committing it (without also syncing it, which we must not) would drop a committed pointer on every push/rotation round trip and brick the re-push.
  // Not synced, therefore not committed: the two must agree.
  '/credentials/masterPasswordVerifier': {
    kind: 'secret',
    encryptAtRest: false,
    commit: false,
  },

  // ── Machines ─────────────────────────────────────────────────────────────
  '/resources/machines/*/ip': { kind: 'pii' },
  '/resources/machines/*/user': { kind: 'pii' },
  '/resources/machines/*/port': { kind: 'public' },
  '/resources/machines/*/datastore': { kind: 'pii' },
  '/resources/machines/*/knownHosts': { kind: 'pii' },
  '/resources/machines/*/infra/publicIPv4': { kind: 'pii' },
  '/resources/machines/*/infra/publicIPv6': { kind: 'pii' },
  '/resources/machines/*/infra/privateAddress': { kind: 'pii' },
  // Published DNS, but it identifies the deployment exactly like the sibling public IPs it resolves to — same kind, or redacting the IPs is pointless.
  '/resources/machines/*/infra/baseDomain': { kind: 'pii' },
  // Firewall topology (arrays of primitives registered at the array level, like backupStrategies/*/include below).
  '/resources/machines/*/infra/tcpPorts': { kind: 'public' },
  '/resources/machines/*/infra/udpPorts': { kind: 'public' },
  // Strategy names; the strategies themselves are registered below.
  '/resources/machines/*/backupStrategies': { kind: 'public' },
  // Cluster backref on materialized pool members — non-secret inventory.
  '/resources/machines/*/cluster/cluster': { kind: 'public' },
  '/resources/machines/*/cluster/pool': { kind: 'public' },
  // When window-only repair fixes may run (`rdc machine repair`); a schedule, not an identifier.
  '/resources/machines/*/maintenanceWindow': { kind: 'public' },

  // ── Datastores (named local/rbd registry; unencrypted by design, 02 §5) ────
  '/resources/datastores/*/backend/kind': { kind: 'public' },
  '/resources/datastores/*/backend/machine': { kind: 'public' },
  '/resources/datastores/*/backend/path': { kind: 'public' },
  '/resources/datastores/*/backend/pool': { kind: 'public' },
  '/resources/datastores/*/backend/image': { kind: 'public' },
  '/resources/datastores/*/cluster': { kind: 'public' },
  '/resources/datastores/*/size': { kind: 'public' },
  '/resources/datastores/*/parent/datastore': { kind: 'public' },
  '/resources/datastores/*/parent/snapshot': { kind: 'public' },

  // ── Clusters (SSH-reachable inventory; no live credentials by design, D15) ──
  '/resources/clusters/*/provider': { kind: 'public' },
  '/resources/clusters/*/network/primitive': { kind: 'public' },
  '/resources/clusters/*/network/cidr': { kind: 'public' },
  '/resources/clusters/*/network/mtu': { kind: 'public' },
  '/resources/clusters/*/pools/*/name': { kind: 'public' },
  '/resources/clusters/*/pools/*/role': { kind: 'public' },
  '/resources/clusters/*/pools/*/count': { kind: 'public' },
  '/resources/clusters/*/pools/*/size': { kind: 'public' },
  '/resources/clusters/*/pools/*/disks/*/purpose': { kind: 'public' },
  '/resources/clusters/*/pools/*/disks/*/size': { kind: 'public' },
  '/resources/clusters/*/pools/*/disks/*/count': { kind: 'public' },
  '/resources/clusters/*/pools/*/labels/*': { kind: 'public' },
  '/resources/clusters/*/kubernetes/distro': { kind: 'public' },
  '/resources/clusters/*/kubernetes/version': { kind: 'public' },
  '/resources/clusters/*/registry/enabled': { kind: 'public' },
  '/resources/clusters/*/registry/upstreams/*': { kind: 'public' },
  '/resources/clusters/*/ceph/pool': { kind: 'public' },
  '/resources/clusters/*/controlNode': { kind: 'public' },
  // Local KVM topology — libvirt network naming + a registry hostname; no credentials by design (D15: kubeconfigs/join tokens never enter the config).
  '/resources/clusters/*/kvm/netName': { kind: 'public' },
  '/resources/clusters/*/kvm/netBase': { kind: 'public' },
  '/resources/clusters/*/kvm/netOffset': { kind: 'public' },
  '/resources/clusters/*/kvm/controlId': { kind: 'public' },
  '/resources/clusters/*/kvm/dockerRegistry': { kind: 'public' },

  // ── Backup strategies (scheduling topology; destination creds live in the destination vaultContent) ── Folder paths and include/ exclude globs are location topology, same sensitivity as datastore paths.
  '/resources/backupStrategies/*/schedule': { kind: 'public' },
  '/resources/backupStrategies/*/mode': { kind: 'public' },
  '/resources/backupStrategies/*/enabled': { kind: 'public' },
  '/resources/backupStrategies/*/bandwidthLimit': { kind: 'public' },
  '/resources/backupStrategies/*/readBandwidthLimit': { kind: 'public' },
  '/resources/backupStrategies/*/cpuLimit': { kind: 'public' },
  '/resources/backupStrategies/*/include': { kind: 'public' },
  '/resources/backupStrategies/*/exclude': { kind: 'public' },
  '/resources/backupStrategies/*/includeForks': { kind: 'public' },
  // Protection targets: durations, a size and a hook policy; scheduling topology like `schedule`.
  // Removed key, replaced by repoTargets. The schema refuses any value (z.never), so no content can exist; the pointer stays registered so the coverage walker sees a closed schema.
  '/resources/backupStrategies/*/repoSchedules': { kind: 'public' },
  '/resources/backupStrategies/*/rpo': { kind: 'public' },
  '/resources/backupStrategies/*/indexEvery': { kind: 'public' },
  '/resources/backupStrategies/*/hookTimeout': { kind: 'public' },
  '/resources/backupStrategies/*/hookFailure': { kind: 'public' },
  '/resources/backupStrategies/*/repoTargets/*/rpo': { kind: 'public' },
  '/resources/backupStrategies/*/repoTargets/*/cellSize': { kind: 'public' },
  '/resources/backupStrategies/*/repoTargets/*/indexEvery': { kind: 'public' },
  '/resources/backupStrategies/*/repoTargets/*/hookTimeout': { kind: 'public' },
  '/resources/backupStrategies/*/repoTargets/*/hookFailure': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/kind': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/name': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/enabled': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/bandwidthLimit': { kind: 'public' },
  // A destination names the registered store it writes to (`target`, a store id; absent means home). `endpoint` and `vaultContent` are removed fields the schema refuses (z.never); their pointers stay registered, as for repoSchedules.
  '/resources/backupStrategies/*/destinations/*/target': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/mode': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/from': { kind: 'public' },
  '/resources/backupStrategies/*/destinations/*/endpoint': { kind: 'identifier' },
  '/resources/backupStrategies/*/destinations/*/vaultContent': { kind: 'secret' },
  // Verification switches and a cron; non-sensitive.
  '/resources/backupStrategies/*/verify/off': { kind: 'public' },
  '/resources/backupStrategies/*/verify/spotAfterRun': { kind: 'public' },
  '/resources/backupStrategies/*/verify/deepSchedule': { kind: 'public' },
  // GFS retention knobs (counts; enforced server-side). Non-sensitive policy.
  '/resources/backupStrategies/*/retention/keepLast': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepHourly': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepDaily': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepWeekly': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepMonthly': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepYearly': { kind: 'public' },
  '/resources/backupStrategies/*/retention/keepWithinSeconds': { kind: 'public' },

  // ── Removed: resources.storages ── The schema refuses any value (z.never), so no content can exist; the pointer stays registered, as a secret, so the coverage walker sees a closed schema and a hand-edited config can never leak credentials through a redaction log.
  '/resources/storages': { kind: 'secret' },

  // ── Repositories (structural tags: name -> tags -> tag -> record) ──────────
  '/resources/repositories/*/grand': { kind: 'public' },
  '/resources/repositories/*/placement/datastore': { kind: 'public' },
  '/resources/repositories/*/placement/machine': { kind: 'public' },
  '/resources/repositories/*/tags/*/repositoryGuid': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/credential': { kind: 'credential' },
  '/resources/repositories/*/tags/*/grandGuid': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/parentGuid': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/restoredFrom': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/restored/from': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/restored/at': { kind: 'public' },
  '/resources/repositories/*/tags/*/restored/snapshot': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/lineage': { kind: 'public' },
  '/resources/repositories/*/tags/*/restored/lineage': { kind: 'identifier' },
  '/resources/repositories/*/tags/*/immutable': { kind: 'public' },
  '/resources/repositories/*/tags/*/sshPrivateKey': { kind: 'credential' },
  '/resources/repositories/*/tags/*/sshPublicKey': { kind: 'public' },
  '/resources/repositories/*/tags/*/secrets/*/value': { kind: 'secret' },
  '/resources/repositories/*/tags/*/secrets/*/mode': { kind: 'public' },
  '/resources/repositories/*/tags/*/secrets/*/fork': { kind: 'public' },
  '/resources/repositories/*/tags/*/secrets/*/testValue': { kind: 'secret' },

  // ── Deleted (archived) repositories ──────────────────────────────────────
  '/resources/deletedRepositories/*/repositoryGuid': { kind: 'identifier' },
  '/resources/deletedRepositories/*/credential': { kind: 'credential' },
  '/resources/deletedRepositories/*/grandGuid': { kind: 'identifier' },
  '/resources/deletedRepositories/*/parentGuid': { kind: 'identifier' },
  '/resources/deletedRepositories/*/restoredFrom': { kind: 'identifier' },
  '/resources/deletedRepositories/*/restored/from': { kind: 'identifier' },
  '/resources/deletedRepositories/*/restored/at': { kind: 'public' },
  '/resources/deletedRepositories/*/restored/snapshot': { kind: 'identifier' },
  '/resources/deletedRepositories/*/lineage': { kind: 'public' },
  '/resources/deletedRepositories/*/restored/lineage': { kind: 'identifier' },
  '/resources/deletedRepositories/*/sshPrivateKey': { kind: 'credential' },
  '/resources/deletedRepositories/*/secrets/*/value': { kind: 'secret' },
  '/resources/deletedRepositories/*/secrets/*/mode': { kind: 'public' },
  '/resources/deletedRepositories/*/secrets/*/fork': { kind: 'public' },
  '/resources/deletedRepositories/*/secrets/*/testValue': { kind: 'secret' },
  '/resources/deletedRepositories/*/sshPublicKey': { kind: 'public' },
  '/resources/deletedRepositories/*/immutable': { kind: 'public' },
  '/resources/deletedRepositories/*/name': { kind: 'public' },
  '/resources/deletedRepositories/*/tag': { kind: 'public' },
  '/resources/deletedRepositories/*/deletedAt': { kind: 'public' },
  '/resources/deletedRepositories/*/placement/machine': { kind: 'public' },
  '/resources/deletedRepositories/*/placement/datastore': { kind: 'public' },
  '/resources/deletedRepositories/*/asideUntil': { kind: 'public' },
  '/resources/deletedRepositories/*/asideOn': { kind: 'public' },
  '/resources/deletedRepositories/*/asideIn': { kind: 'public' },
  '/resources/deletedRepositories/*/asideLeft': { kind: 'public' },

  // ── Cloud providers ──────────────────────────────────────────────────────
  '/resources/cloudProviders/*/apiToken': { kind: 'secret' },
  '/resources/cloudProviders/*/sshUser': { kind: 'pii' },
  // Provider-catalog plumbing: OpenTofu module source/attribute names and instance/image/region labels. The only live secrets in this family are apiToken and the operator identity in sshUser, above.
  '/resources/cloudProviders/*/provider': { kind: 'public' },
  '/resources/cloudProviders/*/source': { kind: 'public' },
  '/resources/cloudProviders/*/region': { kind: 'public' },
  '/resources/cloudProviders/*/instanceType': { kind: 'public' },
  '/resources/cloudProviders/*/image': { kind: 'public' },
  '/resources/cloudProviders/*/version': { kind: 'public' },
  '/resources/cloudProviders/*/tokenAttr': { kind: 'public' },
  '/resources/cloudProviders/*/resource': { kind: 'public' },
  '/resources/cloudProviders/*/labelAttr': { kind: 'public' },
  '/resources/cloudProviders/*/regionAttr': { kind: 'public' },
  '/resources/cloudProviders/*/sizeAttr': { kind: 'public' },
  '/resources/cloudProviders/*/imageAttr': { kind: 'public' },
  '/resources/cloudProviders/*/ipv4Output': { kind: 'public' },
  '/resources/cloudProviders/*/ipv6Output': { kind: 'public' },
  '/resources/cloudProviders/*/sshKey/attr': { kind: 'public' },
  '/resources/cloudProviders/*/sshKey/format': { kind: 'public' },
  '/resources/cloudProviders/*/sshKey/keyResource': { kind: 'public' },

  // ── Infra ────────────────────────────────────────────────────────────────
  '/infra/certEmail': { kind: 'pii' },
  '/infra/cfDnsZoneId': { kind: 'identifier' },

  // ── State (runtime status half; synced like the rest, T17) ─────────────────── `state` travels in the blob, but nothing here carries a commitment: any non-public entry below sets `commit: false`. Runtime observations come and go (a replica set is removed, a cert cache is replaced), and a committed pointer could only vanish with the anti-downgrade proof a deletion needs (F2). Runtime observations are registered
  // `public` so the coverage gate forces a conscious sensitivity choice whenever a new runtime field lands; records and arrays whose values are primitives are registered at the container level (same style as backupStrategies/*/include).
  '/state/datastores/*/attachedTo': { kind: 'public' },
  '/state/datastores/*/lastHolder': { kind: 'public' },
  '/state/datastores/*/writes': { kind: 'public' },
  '/state/datastores/*/mounted': { kind: 'public' },
  '/state/datastores/*/mountPath': { kind: 'public' },
  '/state/datastores/*/attachedAt': { kind: 'public' },
  '/state/datastores/*/holders/loops': { kind: 'public' },
  '/state/datastores/*/holders/dm': { kind: 'public' },
  '/state/datastores/*/holders/volumes': { kind: 'public' },
  '/state/machines/*/lastSeenAt': { kind: 'public' },
  '/state/machines/*/renetVersion': { kind: 'public' },
  // A one-way hash of the hardware, by which the account server knows the machine.
  '/state/machines/*/machineCode': { kind: 'identifier' },
  '/state/machines/*/earlierCodes/*': { kind: 'identifier' },
  '/state/clusters/*/memberIds': { kind: 'public' },
  '/state/clusters/*/k3sVersion': { kind: 'public' },
  '/state/clusters/*/nodes/*/k3sVersion': { kind: 'public' },
  '/state/clusters/*/nodes/*/lastSeenAt': { kind: 'public' },
  '/state/repos/*/*/networkId': { kind: 'public' },
  '/state/repos/*/*/registryPort': { kind: 'public' },
  '/state/repos/*/*/gpuDevices': { kind: 'public' },
  '/state/repos/*/*/lifecycleRoot': { kind: 'public' },
  '/state/repos/*/*/lifecyclePaths': { kind: 'public' },
  '/state/repos/*/*/pushState/*/verifiedBase': { kind: 'public' },
  '/state/repos/*/*/pushState/*/lastPushAt': { kind: 'public' },
  '/state/repos/*/*/pushState/*/method': { kind: 'public' },
  '/state/repos/*/*/movedFrom/machine': { kind: 'public' },
  '/state/repos/*/*/movedFrom/at': { kind: 'public' },
  '/state/repos/*/*/headCommit': { kind: 'public' },
  '/state/repos/*/*/commitMessage': { kind: 'public' },
  '/state/repos/*/*/commitAuthor': { kind: 'public' },
  '/state/repos/*/*/commitParent': { kind: 'public' },
  '/state/repos/*/*/head': { kind: 'public' },
  '/state/repos/*/*/branches': { kind: 'public' },
  '/state/repos/*/*/reflog/*/ref': { kind: 'public' },
  '/state/repos/*/*/reflog/*/from': { kind: 'public' },
  '/state/repos/*/*/reflog/*/to': { kind: 'public' },
  '/state/repos/*/*/reflog/*/at': { kind: 'public' },
  '/state/repos/*/*/reflog/*/message': { kind: 'public' },
  '/state/networkIds/next': { kind: 'public' },
  // The Terms acceptance the CLI recorded for the anonymous Free License: a version, the text's hash, a timestamp and the method. No secret, so all four leaves are public.
  '/state/terms/version': { kind: 'public' },
  '/state/terms/sha256': { kind: 'public' },
  '/state/terms/acceptedAt': { kind: 'public' },
  '/state/terms/language': { kind: 'public' },
  '/state/terms/method': { kind: 'public' },
  '/state/licenseContact/server': { kind: 'identifier' },
  '/state/licenseContact/confirmedAt': { kind: 'public' },
  // Last-backup-activity record per repo (state). All leaves are runtime observations keyed by a repo name the config already lists in the clear — registered public, so nothing here is committed.
  '/state/backupRuns/*/lastRunAt': { kind: 'public' },
  '/state/backupRuns/*/kind': { kind: 'public' },
  '/state/backupRuns/*/status': { kind: 'public' },
  '/state/backupRuns/*/snapshotId': { kind: 'public' },
  '/state/backupRuns/*/storedBytes': { kind: 'public' },
  '/state/backupRuns/*/addedBytes': { kind: 'public' },
  '/state/backupRuns/*/error': { kind: 'public' },
  // A request to the account server that is still open, by the GUID of a repository the config lists already.
  '/state/openMarkCancels/*/since': { kind: 'public' },
  '/state/openMarkCancels/*/tried': { kind: 'public' },
  // Which base copies of pushes are still on machines that the config lists already.
  '/leftCopies/pushBases/*/repository': { kind: 'public' },
  '/leftCopies/pushBases/*/guid': { kind: 'public' },
  '/leftCopies/pushBases/*/machines/*': { kind: 'public' },
  '/leftCopies/pushBases/*/since': { kind: 'public' },
  // Where a copy lies on a machine that the config lists already, by the GUID of a fork.
  '/leftCopies/temporaryForks/*/machine': { kind: 'public' },
  '/leftCopies/temporaryForks/*/datastore': { kind: 'public' },
  '/leftCopies/temporaryForks/*/since': { kind: 'public' },
  // Per-machine epoch-ms of the last opportunistic licence-refresh attempt. Public: a rate-limiting timestamp keyed by a machine name the config already lists in the clear, carrying no credential and no repo identity.
  '/state/licenseRefresh/*': { kind: 'public' },
  // Per-machine renet provision/verify cache: version/hash/arch/timestamps of the last proven-current provision. Public: a binary hash and timestamps keyed by host:port the config already lists in the clear — no credential.
  '/state/renetProvision/*/version': { kind: 'public' },
  '/state/renetProvision/*/hash': { kind: 'public' },
  '/state/renetProvision/*/arch': { kind: 'public' },
  '/state/renetProvision/*/verifiedAt': { kind: 'public' },
  '/state/renetProvision/*/setupVerifiedAt': { kind: 'public' },
  '/state/renetProvision/*/srcMtimeMs': { kind: 'public' },
  '/state/renetProvision/*/srcSize': { kind: 'public' },
  // ACME cert cache moved from /infra/acmeCertCache. `data` is the compressed acme.json dump — Traefik resolver state with private keys inside — `commit:false` per the state rule above; it is encrypted at rest locally and travels decrypted inside the CEK-encrypted blob. The fields beside it are the domain/expiry inventory and transfer bookkeeping.
  '/state/certCache/*/baseDomain': { kind: 'public' },
  '/state/certCache/*/updatedAt': { kind: 'public' },
  '/state/certCache/*/sourceMachine': { kind: 'public' },
  '/state/certCache/*/certCount': { kind: 'public' },
  '/state/certCache/*/certs': { kind: 'public' },
  '/state/certCache/*/data': { kind: 'credential', commit: false },
  '/state/certCache/*/rawSize': { kind: 'public' },
  // Managed replica/canary sets (spec 05, R2-F17). repoGuid mirrors the spec-side repositoryGuid (identifier there), so it gets the same agent-redaction here; commit:false per the state rule above.
  '/state/replicaSets/*/repo': { kind: 'public' },
  '/state/replicaSets/*/phase': { kind: 'public' },
  '/state/replicaSets/*/refreshing': { kind: 'public' },
  '/state/replicaSets/*/repoGuid': { kind: 'identifier', commit: false },
  '/state/replicaSets/*/label': { kind: 'identifier', commit: false },
  '/state/replicaSets/*/datastore': { kind: 'public' },
  '/state/replicaSets/*/cluster': { kind: 'public' },
  '/state/replicaSets/*/replicas/*/index': { kind: 'public' },
  '/state/replicaSets/*/replicas/*/fork': { kind: 'public' },
  '/state/replicaSets/*/replicas/*/node': { kind: 'public' },
  '/state/replicaSets/*/headless': { kind: 'public' },
  '/state/replicaSets/*/refresh': { kind: 'public' },
  '/state/replicaSets/*/snapshot': { kind: 'public' },
  '/state/replicaSets/*/createdAt': { kind: 'public' },
  '/state/replicaSets/*/refreshedAt': { kind: 'public' },
  '/state/canaries/*/repo': { kind: 'public' },
  '/state/canaries/*/repoGuid': { kind: 'identifier', commit: false },
  '/state/canaries/*/cluster': { kind: 'public' },
  '/state/canaries/*/service': { kind: 'public' },
  '/state/canaries/*/image': { kind: 'public' },
  '/state/canaries/*/port': { kind: 'public' },
  '/state/canaries/*/replicas': { kind: 'public' },
  '/state/canaries/*/weight': { kind: 'public' },
  '/state/canaries/*/undoSnapshot': { kind: 'public' },
  '/state/canaries/*/createdAt': { kind: 'public' },
  '/state/canaries/*/updatedAt': { kind: 'public' },
  '/state/reconciledAt': { kind: 'public' },

  // ── Remote (config store pointer) ──────────────────────────────────────── HOST-LOCAL bootstrap data: how THIS host reaches the store. It is never carried in the blob (a pulled config self-evidently already knows its store; the wire identity lives in the plaintext envelope), so it must not be committed either — the CLI pushes its on-disk document with `remote` present, and a
  // committed-but-not-carried pointer is dropped by the first pull, making the re-push fail anti-downgrade. Same doctrine as masterPasswordVerifier: not synced, therefore not committed.
  '/remote/apiUrl': { kind: 'identifier', commit: false },
  '/remote/storeId': { kind: 'identifier', commit: false },
  '/remote/configId': { kind: 'identifier', commit: false },
  '/remote/teamId': { kind: 'identifier', commit: false },
  '/remote/storageKeyId': { kind: 'identifier', commit: false },
  // Region display label ("eu"/"us"); public, so never committed either — consistent with the host-local doctrine of its siblings above.
  '/remote/dataRegion': { kind: 'public' },
  // Offline read-cache metadata (last pulled server version + timestamp). Host-local observations, same doctrine as dataRegion: public, not committed.
  '/remote/cachedVersion': { kind: 'public' },
  '/remote/cachedAt': { kind: 'public' },

  // ── Local binary override ──────────────────────────────────────────────── renetPath is a user-set filesystem override (e.g. /opt/bin/renet). It is not a secret — marking it public lets `config show` surface the actual value so scripts and tests can verify which binary is in use. A user who embeds their home directory ("/home/alice/bin/renet") accepts that the path surfaces
  // like any other resource path they chose.
  '/renetPath': { kind: 'public' },

  // ── Preview overlay (PLAN-preview-signer.md D8) ─────────────────────────── This device's switch to a PR preview: device-local (DEVICE_LOCAL_POINTERS), so never synced and never committed. The name is the preview's unguessable address (ruling 7), so it and the host and channel derived from it are identifiers, redacted from agents.
  '/preview/name': { kind: 'identifier', commit: false },
  '/preview/host': { kind: 'identifier', commit: false },
  '/preview/channel': { kind: 'identifier', commit: false },
  '/preview/enteredAt': { kind: 'public' },
  '/preview/licenceEndsAt': { kind: 'public' },
  '/preview/formatChange/formats': { kind: 'public' },
  '/preview/formatChange/reason': { kind: 'public' },
  '/preview/previous/cliVersion': { kind: 'public' },
  '/preview/previous/cliSha256': { kind: 'public' },
  '/preview/previous/updateChannel': { kind: 'public' },
  '/preview/previous/binaryPath': { kind: 'public' },
  '/preview/touched/*/slot': { kind: 'public' },
  '/preview/touched/*/version': { kind: 'public' },
  '/preview/touched/*/sha256': { kind: 'public' },
  '/preview/touched/*/touchedAt': { kind: 'public' },
};

/**
 * Fully-populated registry, keyed by template. All fields in SensitivityMeta
 * are non-optional on values (defaults filled in).
 */
export const SENSITIVITY_REGISTRY: Map<PointerTemplate, Required<SensitivityMeta>> = new Map(
  Object.entries(RAW_REGISTRY).map(([k, v]) => [k, withDefaults(v)])
);

/**
 * Device-local pointers: the ONE exclusion list of config sync. Everything in a config document syncs
 * (operator ruling 2026-09-25, PLAN-config-sync-hardening T17), `state` included, except the value at
 * each pointer here, which belongs to this device alone:
 *
 * - `toFullConfig` (payload.ts) pushes the document minus these pointers, so the server copy never
 *   carries them;
 * - `overlayDeviceLocal` (packages/cli/src/services/config/remote-cache.ts) takes this device's value at
 *   each of them over a pulled or just-pushed server copy, absence included.
 *
 * `__tests__/device-local-registry.test.ts` fails when an entry no longer names a schema node, and
 * proves every other key round-trips.
 *
 * - `/schemaVersion`, `/version`: the local file's format marker and its own optimistic counter. The
 *   server's envelope version lives in `remote.cachedVersion`.
 * - `/remote`: how this device reaches the store (commit:false throughout).
 * - `/encryption`: this file's at-rest mode and its per-field ciphertexts; the push carries the
 *   decrypted values instead.
 * - `/renetPath`: a filesystem override for this device's renet binary.
 * - `/preview`: this device's switch to a PR preview (PLAN-preview-signer.md D8). The preview CLI
 *   binary, its token file and the renet slots it records belong to this device; another device
 *   pulling the config stays on the real server.
 * - `/credentials/masterPasswordVerifier`: meaningful only to this file's at-rest mode (F4).
 * - `/account/accountServer`, `/account/e2ePublicKey`: the login of this device (operator ruling
 *   2026-09-25, "Logout is per device"). `rdc auth login` writes both and `logout` clears
 *   both; the login token itself already lives beside the config file. `updateChannel` is written by
 *   login too but survives logout and is an update preference, so it syncs (ruling D3), as does
 *   `userEmail`, which login never writes.
 *
 * Pointers are one or two segments deep. No pointer here may carry a committed template: a
 * committed-but-not-carried pointer bricks the re-push (anti-downgrade).
 */
export const DEVICE_LOCAL_POINTERS = [
  '/schemaVersion',
  '/version',
  '/remote',
  '/encryption',
  '/renetPath',
  '/preview',
  '/credentials/masterPasswordVerifier',
  '/account/accountServer',
  '/account/e2ePublicKey',
] as const satisfies readonly PointerTemplate[];

/**
 * What only a person may change: the values that decide what an AI agent may do, which servers this
 * device believes, and what runs with its rights. No proof of the old value lifts this. The CLI refuses
 * an agent and a served request (packages/cli/src/services/config/field-gate.ts), whichever pointer the
 * edit is aimed at.
 *
 * - `/policy`: the local ceiling itself.
 * - `/remote`, `/id`: which store and which policy record govern the config. Without `/remote` the
 *   config is judged as a local one.
 * - `/account/accountServer`, `/account/e2ePublicKey`, `/preview`: the server that is asked, and the key
 *   it is believed by.
 * - `/account/releasesUrl`, `/renetPath`: where the programs come from that run here and, as root, on
 *   the machines.
 * - `/access`: who may log in to the machines. An agent uses `config access` and `machine access`, which
 *   know the development machines.
 * - `/leftCopies`: which disks on the machines are no apps, so that a delete may remove them.
 * - `/credentials/backupStores`: the keys that can delete the backups in a customer's own store. A person
 *   gives and removes one with `backup store key`.
 * - `/encryption`, `/schemaVersion`, `/version`: the document's own plumbing.
 *
 * Every pointer that coverage.ts leaves out of the registry has to stand here, because nothing else
 * guards an unregistered value; `__tests__/coverage.test.ts` holds that.
 */
export const PERSON_ONLY_POINTERS = [
  '/policy',
  '/remote',
  '/id',
  '/account/accountServer',
  '/account/e2ePublicKey',
  '/preview',
  '/account/releasesUrl',
  '/renetPath',
  '/access',
  '/leftCopies',
  '/credentials/backupStores',
  '/encryption',
  '/schemaVersion',
  '/version',
] as const satisfies readonly PointerTemplate[];

/**
 * The same for values that exist once per entry. `any`: every change. `once-set`: a change or removal; an
 * agent may still add an entry with its own value.
 *
 * - The source of a cloud provider module is code that a later cluster run executes.
 * - The address of an AI provider is where its stored key is sent.
 * - Which tag a repository's bare name means, and where it is placed, decide by which rules a command on it is judged.
 */
export const PERSON_ONLY_TEMPLATES: ReadonlyMap<PointerTemplate, 'any' | 'once-set'> = new Map([
  ['/resources/cloudProviders/*/source', 'any'],
  ['/ai/providers/*/baseURL', 'once-set'],
  ['/resources/repositories/*/grand', 'once-set'],
  ['/resources/repositories/*/placement/machine', 'once-set'],
  ['/resources/repositories/*/placement/datastore', 'once-set'],
]);

/**
 * Read-only list of all sensitivity templates. Useful for tests and coverage gates.
 */
export function listSensitivityTemplates(): readonly PointerTemplate[] {
  return [...SENSITIVITY_REGISTRY.keys()];
}

/** True when `template` is `pointer` or lies under it (`/encryption` covers `/encryption/kdf/salt`). */
function coveredBy(template: PointerTemplate, pointer: PointerTemplate): boolean {
  return template === pointer || template.startsWith(`${pointer}/`);
}

/**
 * Templates that are both device-local and sealed at rest (PLAN-config-sealed-local.md D7).
 *
 * A sealed leaf must be restorable from the store: when a device loses its seal key, the recovery
 * re-pulls the config and drops every sealed leaf of the old file. A device-local leaf is never
 * pulled, so sealing one would turn a lost key into lost data. The answer must stay empty;
 * `__tests__/config-field-crypto-seal.test.ts` in the CLI holds it there. Parameters exist so a test
 * can prove the check catches an offending fixture.
 */
export function deviceLocalSealedTemplates(
  registry: ReadonlyMap<PointerTemplate, Required<SensitivityMeta>> = SENSITIVITY_REGISTRY,
  deviceLocal: readonly PointerTemplate[] = DEVICE_LOCAL_POINTERS
): PointerTemplate[] {
  return [...registry.entries()]
    .filter(
      ([template, meta]) => meta.encryptAtRest && deviceLocal.some((p) => coveredBy(template, p))
    )
    .map(([template]) => template);
}
