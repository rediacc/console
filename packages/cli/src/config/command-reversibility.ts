/**
 * The reversibility table (PLAN-sma-guardrails Design 5, box GR7): one row per contract command.
 * Signed-Off: ASKED:2026-12-18T20:47Z (operator, batch 5 of worklist #3a041999; Design 6 follow-ups batch 6, 20:49Z)
 *
 * Each row carries the command's class (`R` reversible by a declared inverse or a read, `U` a data
 * risk in place, `X` irreversible), what it touches (`target`, `source-only`, `machine`, `local`),
 * whether an original repo needs a recovery point first (R14), how an AI reaches it (`aiAccess`),
 * its approval tiers (`permitKind`) and a one-line reason.
 *
 * Approval is the class plus one run-time fact: does the command touch its named repo, and is that
 * repo a grand. Grand or fork is decided by GUID (`repoStateOfRecord`, never by the name or a
 * `:tag`), and an unresolvable repo counts as a grand ({@link approvalTier}).
 *
 * The signed table (ASKED:2026-12-18T20:47Z) settles the 18 commands whose two older flags
 * disagreed (severity `caution`, MCP `destructive`): on a fork every one runs with no prompt; on a
 * grand `repo fork`, `repo checkout` and `repo commit` are free, `repo up`, `repo exec`,
 * `repo migrate`, `backup repair`, `backup reconcile` and `repo create` need an Approve click, and
 * `repo merge`, `repo pull`, `backup restore` and a `repo push` that overwrites an existing grand on
 * the other machine need a security-key tap. Machine-wide `machine restart-services`,
 * `machine converge`, `backup toc-key sync` and `config prune` (none as a preview) need a click,
 * `machine provision` a tap. Every other row follows the drafting rule: the stricter of
 * `COMMAND_SEVERITY` and the MCP `destructive` flag; destructive on a fork is a click, destructive
 * on a grand or irreversible (money, machine removal) a tap; a caution row is a click.
 *
 * Until the `Signed-Off:` line above exists, {@link effectiveRow} gives those 18 commands the
 * union of the two flags (class at least `U`, a tap on a grand and a click on a fork), so no hold
 * loosens before the operator signs. scripts/gen/reversibility.ts checks the table against the
 * commands; the contract generator copies each row into `ContractCommand.reversibility`.
 */

import type {
  AiAccess,
  ApprovalCondition,
  ApprovalTier,
  CommandSeverity,
  CommandTouches,
  ContractReversibility,
  PermitKind,
  ReversibilityClass,
} from '@rediacc/shared/cli-contract/types';
import type { RepoState } from '@rediacc/shared/policy';

/** The signature the header's `Signed-Off:` line carries; `null` before the operator signs. */
export const REVERSIBILITY_SIGNED_OFF: string | null = 'ASKED:2026-12-18T20:47Z';

/** One row: the contract's reversibility fields plus the one-line reason the operator signed. */
export interface ReversibilityRow extends ContractReversibility {
  reason: string;
}

const tiers = (grand: ApprovalTier, fork: ApprovalTier = grand): PermitKind => ({ grand, fork });

/** Runs with no prompt anywhere. */
const FREE = tiers('none');
/** An Approve click anywhere. */
const CLICK = tiers('click');
/** A security-key tap anywhere. */
const TAP = tiers('tap');
/** An Approve click on a grand, no prompt on a fork. */
const CLICK_ON_GRAND = tiers('click', 'none');
/** A security-key tap on a grand, no prompt on a fork. */
const TAP_ON_GRAND = tiers('tap', 'none');
/** The drafting rule for a destructive row: a tap on a grand, a click on a fork. */
const DESTRUCTIVE = tiers('tap', 'click');
/** `repo push`: a click from a grand, a tap when it overwrites an existing grand on the other machine. */
const PUSH: PermitKind = {
  ...CLICK_ON_GRAND,
  when: { condition: 'overwrites-grand', tier: 'tap' },
};
/** `config prune`: a click, nothing when it runs as a preview. */
const PRUNE: PermitKind = { ...CLICK, when: { condition: 'preview', tier: 'none' } };

/** A row's class, what it touches and its AI access, in that order: `'U target tool'`. */
type RowSpec = `${ReversibilityClass} ${CommandTouches} ${AiAccess}`;

function row(spec: RowSpec, permitKind: PermitKind, reason: string): ReversibilityRow {
  const [cls, touches, aiAccess] = spec.split(' ') as [
    ReversibilityClass,
    CommandTouches,
    AiAccess,
  ];
  return { class: cls, touches, needsRecoveryPoint: false, aiAccess, permitKind, reason };
}

/** A row whose command needs a recovery point on an original repo first (R14). */
function rowRp(spec: RowSpec, permitKind: PermitKind, reason: string): ReversibilityRow {
  return { ...row(spec, permitKind, reason), needsRecoveryPoint: true };
}

export const COMMAND_REVERSIBILITY: Readonly<Record<string, ReversibilityRow>> = {
  'advisory check': row(
    'R target tool',
    FREE,
    'Check repositories against an advisory. Reads only.'
  ),
  'advisory import': row(
    'R local handoff',
    CLICK,
    'Import a signed advisory feed file. Changes state that its inverse command restores.'
  ),
  'advisory list': row('R local tool', FREE, 'List curated advisories. Reads only.'),
  'advisory show': row('R local tool', FREE, 'Show one curated advisory. Reads only.'),
  'auth login': row(
    'R local tool',
    CLICK,
    'Authenticate via browser or API token. Changes state that its inverse command restores.'
  ),
  'auth logout': row(
    'U local tool',
    CLICK,
    'Clear stored subscription token. Changes or removes local state in place.'
  ),
  'auth register': row(
    'R local tool',
    CLICK,
    'Create an account in the browser (email pre-filled) and log in. Changes state that its inverse command restores.'
  ),
  'auth status': row(
    'R local tool',
    FREE,
    'Show the identity, account server and token of this device. Reads only.'
  ),
  'auth token': row(
    'R local tool',
    CLICK,
    "Mint a short-lived proxy:exec token from this device's login, for --proxy. Changes state that its inverse command restores."
  ),
  'backup browse': row(
    'R target tool',
    FREE,
    'List the files a repository, or a stored snapshot with --at, contains. Reads only.'
  ),
  'backup cancel': row(
    'R machine tool',
    CLICK,
    'Cancel a running backup on a remote machine. Changes state that its inverse command restores.'
  ),
  'backup check': row(
    'R target tool',
    FREE,
    'Prove a stored snapshot opens with the passphrase by restoring one file. Reads only.'
  ),
  'backup churn': row(
    'R target handoff',
    FREE,
    'Measure repository churn and recommend a cell size. Reads only.'
  ),
  'backup download': row(
    'R source-only handoff',
    CLICK,
    'Copy repository images to a local directory or drive. Writes something new; the named repo is unchanged.'
  ),
  'backup immutability set': row(
    'U local handoff',
    CLICK,
    'Set the delayed-deletion window in days (0 to 30). Changes or removes local state in place.'
  ),
  'backup immutability show': row(
    'R local tool',
    FREE,
    'Show the delayed-deletion window in force. Reads only.'
  ),
  'backup list': row('R machine tool', FREE, 'List backup artifacts on a machine. Reads only.'),
  'backup manifests': row(
    'R local tool',
    FREE,
    'List backup snapshot manifests recorded on the server. Reads only.'
  ),
  'backup purge': row(
    'X target handoff',
    TAP,
    'Delete every stored backup snapshot of a repository. Irreversible: deletes data with no way back.'
  ),
  'backup reconcile': row(
    'U target tool',
    CLICK_ON_GRAND,
    "Reset a repository's stored-bytes ledger to what the store holds (never deletes backup data). Changes the repo in place."
  ),
  'backup repair': rowRp(
    'U target tool',
    CLICK_ON_GRAND,
    "Re-upload backup data the store lost or holds wrong, from this machine's copy. Changes repo data in place; an original needs a recovery point first (R14)."
  ),
  'backup restore': rowRp(
    'U target tool',
    TAP_ON_GRAND,
    'Turn a backup artifact into a live repository. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'backup retention': row(
    'R local tool',
    FREE,
    'Show the snapshot retention policy the server is enforcing. Reads only.'
  ),
  'backup retention clear': row(
    'U local handoff',
    CLICK,
    'Remove the declared policy, so the plan or server default applies again. Changes or removes local state in place.'
  ),
  'backup retention preview': row(
    'R local tool',
    FREE,
    'Show which snapshots the next sweep would delete and the space it would free. Reads only.'
  ),
  'backup retention set': row(
    'U local handoff',
    CLICK,
    'Declare how many snapshots to keep. Changes or removes local state in place.'
  ),
  'backup run': row(
    'R source-only tool',
    CLICK,
    'Run a backup now. Writes something new; the named repo is unchanged.'
  ),
  'backup schedule': row(
    'R machine handoff',
    CLICK,
    'Deploy a backup schedule to a remote machine. Changes state that its inverse command restores.'
  ),
  'backup snapshot': row(
    'R source-only tool',
    CLICK,
    'Upload a backup snapshot: everything the first time, only what changed after that. Writes something new; the named repo is unchanged.'
  ),
  'backup snapshots delete': row(
    'X target handoff',
    TAP,
    'Delete one stored snapshot; its exclusive data is freed by the next garbage collection. Irreversible: deletes data with no way back.'
  ),
  'backup status': row(
    'R machine tool',
    FREE,
    'Show backup status and timer state on a remote machine. Reads only.'
  ),
  'backup strategy bind': row(
    'R local handoff',
    CLICK,
    'Bind a backup strategy to a machine so its schedule is deployed there. Changes state that its inverse command restores.'
  ),
  'backup strategy list': row('R local tool', FREE, 'List all backup strategies. Reads only.'),
  'backup strategy remove': row(
    'U local handoff',
    CLICK,
    'Remove a backup strategy or destination. Changes or removes local state in place.'
  ),
  'backup strategy set': row(
    'R local handoff',
    CLICK,
    'Create or update a backup strategy. Changes state that its inverse command restores.'
  ),
  'backup strategy show': row('R local tool', FREE, 'Show backup strategy details. Reads only.'),
  'backup strategy unbind': row(
    'R local handoff',
    CLICK,
    'Unbind a backup strategy from a machine. Changes state that its inverse command restores.'
  ),
  'backup toc-key sync': row(
    'U machine tool',
    CLICK,
    "Install the repository's listing key on its machine, or replace a different one. Changes the machine in place."
  ),
  'backup undelete': row(
    'R local tool',
    CLICK,
    'Cancel a delayed snapshot delete before it takes effect. Changes state that its inverse command restores.'
  ),
  'backup upload': row(
    'U machine handoff',
    CLICK,
    'Send a downloaded repository image to a machine. Changes the machine in place.'
  ),
  'backup usage': row(
    'R local tool',
    FREE,
    'Show backup storage quota, stored bytes, and per-repo usage. Reads only.'
  ),
  'backup verify': row(
    'R target tool',
    FREE,
    "Verify a repository's backup anchor against the backup store. Reads only."
  ),
  'cluster create': row(
    'X machine never',
    TAP,
    'Provision a configured cluster. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster destroy': row(
    'X machine never',
    TAP,
    'Destroy a cluster and its members. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster evict': row(
    'X machine never',
    TAP,
    'Remove a node from its cluster. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster fork': row(
    'X machine never',
    TAP,
    'Clone a whole cluster (with data). Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster join': row(
    'X machine never',
    TAP,
    'Add a machine to a cluster as an agent. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster kubeconfig': row(
    'R machine tool',
    FREE,
    'Fetch and cache a cluster kubeconfig. Reads only.'
  ),
  'cluster migrate': row(
    'X machine never',
    TAP,
    'Move a whole cluster to another place. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster rehearse': row(
    'R machine handoff',
    CLICK,
    'Boot an ephemeral throwaway fork, health-gate it, then discard. Changes state that its inverse command restores.'
  ),
  'cluster scale': row(
    'X machine never',
    TAP,
    'Scale a cluster pool up or down. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'cluster snapshot create': row(
    'R machine never',
    CLICK,
    'Take a cluster-wide snapshot. Changes state that its inverse command restores.'
  ),
  'cluster snapshot list': row('R machine tool', FREE, 'List cluster snapshots. Reads only.'),
  'cluster status': row('R machine tool', FREE, 'Show clusters and their pools. Reads only.'),
  completion: row(
    'R local handoff',
    FREE,
    'Print a shell completion script for bash, zsh, fish or PowerShell. Reads only.'
  ),
  'config access add': row(
    'R local handoff',
    CLICK,
    'Add or update an access key. Changes state that its inverse command restores.'
  ),
  'config access list': row('R local tool', FREE, "List the config's access keys. Reads only."),
  'config access ranges': row(
    'R local handoff',
    CLICK,
    'Set the config-wide source ranges. Changes state that its inverse command restores.'
  ),
  'config access remove': row(
    'U local handoff',
    CLICK,
    'Remove an access key from the config. Changes or removes local state in place.'
  ),
  'config audit log': row('R local tool', FREE, 'Print recent audit entries as JSON. Reads only.'),
  'config audit tail': row(
    'R local handoff',
    FREE,
    'Stream new audit entries as they are written (Ctrl+C to stop). Reads only.'
  ),
  'config audit verify': row(
    'R local tool',
    FREE,
    'Verify the integrity of the SHA-256 hash chain across all audit entries. Reads only.'
  ),
  'config clear': row(
    'U local handoff',
    CLICK,
    'Clear defaults (all or specific key). Changes or removes local state in place.'
  ),
  'config current': row(
    'R local tool',
    FREE,
    'Show the active config: name, file, resolved server and channel, token state. Reads only.'
  ),
  'config delete': row(
    'X local handoff',
    TAP,
    'Delete a config file. Irreversible: deletes data with no way back.'
  ),
  'config edit': row(
    'R local handoff',
    CLICK,
    'Open the active config in $EDITOR as a redacted JSONC projection. Changes state that its inverse command restores.'
  ),
  'config field get': row(
    'R local tool',
    FREE,
    'Read a single config value by JSON Pointer. Reads only.'
  ),
  'config field list': row(
    'R local tool',
    FREE,
    'List every registered sensitivity pointer template with its kind and commit/encrypt policy. Reads only.'
  ),
  'config field rotate': row(
    'U local handoff',
    CLICK,
    'Rotate a sensitive value without --current. Changes or removes local state in place.'
  ),
  'config field set': row(
    'U local tool',
    CLICK,
    'Write a config value at a JSON Pointer. Changes or removes local state in place.'
  ),
  'config field unset': row(
    'U local tool',
    CLICK,
    'Delete a config value at a JSON Pointer. Changes or removes local state in place.'
  ),
  'config import-machine': row(
    'U local handoff',
    CLICK,
    'Copy a machine and its repositories from another config. Changes or removes local state in place.'
  ),
  'config init': row(
    'R local handoff',
    CLICK,
    'Create a new named config file. Changes state that its inverse command restores.'
  ),
  'config list': row('R local tool', FREE, 'List all config files. Reads only.'),
  'config master-password change': row(
    'R local tool',
    CLICK,
    'Change the master password of a config. Changes state that its inverse command restores.'
  ),
  'config master-password remove': row(
    'U local tool',
    CLICK,
    'Remove the master password from a config. Changes or removes local state in place.'
  ),
  'config master-password set': row(
    'R local tool',
    CLICK,
    'Set a master password on a config. Changes state that its inverse command restores.'
  ),
  'config prune': row(
    'U local tool',
    PRUNE,
    'Sweep stale leftovers from the local config file. Changes or removes local state in place.'
  ),
  'config reconcile': row(
    'U machine tool',
    CLICK,
    'Rebuild runtime state from machine truth. Changes the machine in place.'
  ),
  'config recover': row(
    'U local handoff',
    CLICK,
    'Restore config from backup (.bak) file. Changes or removes local state in place.'
  ),
  'config seal off': row(
    'R local tool',
    CLICK,
    'Opt a config out of sealing and keep its secrets in plaintext. Changes state that its inverse command restores.'
  ),
  'config seal on': row(
    'R local tool',
    CLICK,
    'Seal a remote-enabled config under an OS keyring key. Changes state that its inverse command restores.'
  ),
  'config seal status': row('R local tool', FREE, 'Show the seal mode of a config. Reads only.'),
  'config set': row(
    'R local handoff',
    CLICK,
    'Set a default value (team, region, bridge). Changes state that its inverse command restores.'
  ),
  'config show': row('R local tool', FREE, 'Show current config details. Reads only.'),
  'config ssh remove': row(
    'U local tool',
    CLICK,
    'Remove SSH key from the current config. Changes or removes local state in place.'
  ),
  'config ssh set': row(
    'R local tool',
    CLICK,
    'Set SSH key for the current config. Changes state that its inverse command restores.'
  ),
  'config ssh show': row('R local tool', FREE, 'Show current SSH key configuration. Reads only.'),
  'datastore attach': row(
    'X machine never',
    TAP,
    'Attach a datastore to a machine. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'datastore create': row(
    'X machine never',
    TAP,
    'Create a named datastore on a machine. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'datastore delete': row(
    'X machine never',
    TAP,
    'Destroy a datastore and everything in it. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'datastore detach': row(
    'X machine never',
    TAP,
    'Detach a datastore from its machine. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'datastore fork': row(
    'R machine never',
    CLICK,
    'Fork a datastore instantly. Changes state that its inverse command restores.'
  ),
  'datastore list': row('R machine tool', FREE, 'List named datastores. Reads only.'),
  'datastore resize': row(
    'X machine never',
    TAP,
    'Grow or shrink a datastore. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'datastore snapshot create': row(
    'R machine never',
    CLICK,
    'Snapshot a datastore. Changes state that its inverse command restores.'
  ),
  'datastore snapshot list': row('R machine tool', FREE, 'List datastore snapshots. Reads only.'),
  'datastore status': row('R machine tool', FREE, 'Show one datastore. Reads only.'),
  doctor: row(
    'R local handoff',
    FREE,
    'Diagnose the CLI environment and the server agent integration. Reads only.'
  ),
  'feedback list': row('R local tool', FREE, 'List feedback reports and their status. Reads only.'),
  'feedback report': row(
    'R local tool',
    CLICK,
    'Preview and send a feedback report. Changes state that its inverse command restores.'
  ),
  'feedback show': row('R local tool', FREE, 'Show one feedback report. Reads only.'),
  'forensics level': row(
    'U target handoff',
    CLICK,
    "Set a repository's forensic capture level. Changes the repo in place."
  ),
  'forensics verify': row(
    'R local tool',
    FREE,
    'Verify audit and forensics hash chains of an evidence directory. Reads only.'
  ),
  'incident close': row(
    'R local handoff',
    CLICK,
    'Close an incident; its hold ends 30 days later. Changes state that its inverse command restores.'
  ),
  'incident declare': row(
    'R source-only handoff',
    CLICK,
    'Declare an incident: record, forensic fork and full capture. Writes something new; the named repo is unchanged.'
  ),
  'incident export': row(
    'R local tool',
    FREE,
    "Export and verify an incident's timeline and evidence. Reads only."
  ),
  'incident status': row(
    'R local tool',
    FREE,
    'List incidents or show one with its deadline clocks. Reads only.'
  ),
  'job cancel': row(
    'U machine tool',
    CLICK,
    'Cancel a running detached job. Changes the machine in place.'
  ),
  'job dismiss': row(
    'U machine tool',
    CLICK,
    'Give up on job tickets locally, with no machine call. Changes the machine in place.'
  ),
  'job gc': row(
    'U machine tool',
    CLICK,
    'Remove finished jobs and their logs. Changes the machine in place.'
  ),
  'job list': row(
    'R machine tool',
    FREE,
    'List detached jobs on a machine, newest first. Reads only.'
  ),
  'job logs': row(
    'R machine tool',
    FREE,
    "Replay or follow a detached job's event log. Reads only."
  ),
  'job status': row('R machine tool', FREE, "Show a detached job's status. Reads only."),
  'job wait': row(
    'R machine handoff',
    FREE,
    "Resume following a job from its ticket, then acknowledge it and exit with the job's exit code. Reads only."
  ),
  'legal credits': row(
    'R local tool',
    FREE,
    'Show third-party attributions and license compliance info. Reads only.'
  ),
  'legal terms': row(
    'R local tool',
    FREE,
    'Show the legal documents, the Terms version and the acceptance on record. Reads only.'
  ),
  'machine access push': row(
    'U machine handoff',
    CLICK,
    "Write the machine's access keys into its authorized_keys. Changes the machine in place."
  ),
  'machine access remove': row(
    'R machine handoff',
    CLICK,
    'Unbind an access key from a machine. Changes state that its inverse command restores.'
  ),
  'machine access set': row(
    'R machine handoff',
    CLICK,
    'Bind an access key to a machine. Changes state that its inverse command restores.'
  ),
  'machine access show': row(
    'R machine tool',
    FREE,
    'Show the access keys bound to a machine and the ranges each resolves to there. Reads only.'
  ),
  'machine add': row(
    'R machine tool',
    CLICK,
    'Add a machine to the current config. Changes state that its inverse command restores.'
  ),
  'machine converge': row(
    'U machine tool',
    CLICK,
    'Move stale repository daemons onto the current runtime layout. Changes the machine in place.'
  ),
  'machine deprovision': row(
    'X machine tool',
    TAP,
    'Destroy a cloud-provisioned machine and remove from config. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'machine enrol': row(
    'U machine handoff',
    CLICK,
    'Enrol a machine: one password login installs the trust line. Changes the machine in place.'
  ),
  'machine gpu list': row(
    'R machine tool',
    FREE,
    "List a machine's GPUs, CDI devices and grants. Reads only."
  ),
  'machine health': row(
    'R machine tool',
    FREE,
    'Check machine health for CI/CD pipelines. Reads only.'
  ),
  'machine infra push': row(
    'U machine handoff',
    CLICK,
    'Push infrastructure config to machine. Changes the machine in place.'
  ),
  'machine infra set': row(
    'R machine handoff',
    CLICK,
    'Set infrastructure configuration for a machine. Changes state that its inverse command restores.'
  ),
  'machine infra show': row(
    'R machine tool',
    FREE,
    'Show infrastructure configuration for a machine. Reads only.'
  ),
  'machine infra tls clear': row(
    'R machine handoff',
    CLICK,
    'Remove the certificate cache. Changes state that its inverse command restores.'
  ),
  'machine infra tls pull': row(
    'R machine handoff',
    CLICK,
    'Download and cache TLS certificates from a machine. Changes state that its inverse command restores.'
  ),
  'machine infra tls push': row(
    'U machine handoff',
    CLICK,
    'Upload cached TLS certificates to a machine. Changes the machine in place.'
  ),
  'machine infra tls status': row(
    'R machine tool',
    FREE,
    'Show cached certificate inventory. Reads only.'
  ),
  'machine list': row('R machine tool', FREE, 'List machines. Reads only.'),
  'machine provision': row(
    'X machine tool',
    TAP,
    'Provision a new machine on a cloud provider using OpenTofu. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'machine prune': row(
    'X machine tool',
    TAP,
    'Prune orphaned resources and stale snapshots. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'machine remove': row(
    'X machine tool',
    TAP,
    'Remove a machine from the config. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'machine repair': row(
    'U machine handoff',
    CLICK,
    "Run the safe fixes for a machine's health findings, then re-check. Changes the machine in place."
  ),
  'machine restart-services': row(
    'U machine tool',
    CLICK,
    'Restart the Rediacc services onto the installed version. Changes the machine in place.'
  ),
  'machine scan-keys': row(
    'R machine tool',
    FREE,
    'Scan SSH host keys for machines in the current config. Reads only.'
  ),
  'machine setup': row(
    'U machine tool',
    CLICK,
    'Provision a remote machine for repositories. Changes the machine in place.'
  ),
  'machine status': row('R machine tool', FREE, 'Show machine status. Reads only.'),
  'mcp serve': row(
    'R local tool',
    CLICK,
    'Start MCP server (stdio transport). Changes state that its inverse command restores.'
  ),
  notices: row(
    'R local handoff',
    FREE,
    "List the account's notices: license expiry, backup health, renewals, certificates and Terms. Reads only."
  ),
  'ops check': row('R machine tool', FREE, 'Verify virtualization prerequisites. Reads only.'),
  'ops down': row(
    'X machine tool',
    TAP,
    'Destroy VM cluster. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'ops setup': row(
    'R machine tool',
    CLICK,
    'Install virtualization prerequisites. Changes state that its inverse command restores.'
  ),
  'ops ssh': row(
    'R machine handoff',
    CLICK,
    'SSH into a VM. Changes state that its inverse command restores.'
  ),
  'ops status': row('R machine tool', FREE, 'Show VM cluster status. Reads only.'),
  'ops up': row(
    'R machine tool',
    CLICK,
    'Provision VM cluster locally. Changes state that its inverse command restores.'
  ),
  'plan redeem': row(
    'R local tool',
    CLICK,
    'Redeem a campaign code for the organization. Changes state that its inverse command restores.'
  ),
  'plan refresh': row(
    'R machine tool',
    CLICK,
    'Refresh licenses from the account server. Changes state that its inverse command restores.'
  ),
  'plan retire': row(
    'U local tool',
    CLICK,
    'Retire the license of a repository that is gone, so it leaves the license counts and notices. Changes or removes local state in place.'
  ),
  'plan status': row(
    'R machine tool',
    FREE,
    'Show subscription, and license state for a machine. Reads only.'
  ),
  'plan upgrade': row(
    'R local tool',
    FREE,
    'Open the portal page to upgrade the plan. Reads only.'
  ),
  'preview leave': row(
    'R machine handoff',
    FREE,
    'Return to the published rdc and server agent. Reads only.'
  ),
  'preview status': row('R local tool', FREE, 'Show the active preview. Reads only.'),
  'preview use': row(
    'R local tool',
    CLICK,
    'Switch to a preview. Changes state that its inverse command restores.'
  ),
  'provider add': row(
    'R local tool',
    CLICK,
    'Add a cloud provider. Changes state that its inverse command restores.'
  ),
  'provider list': row('R local tool', FREE, 'List configured cloud providers. Reads only.'),
  'provider remove': row(
    'U local tool',
    CLICK,
    'Remove a cloud provider configuration. Changes or removes local state in place.'
  ),
  'repo admin archive list': row(
    'R local tool',
    FREE,
    'List archived repository records. Reads only.'
  ),
  'repo admin archive purge': row(
    'X local tool',
    TAP,
    'Permanently delete archived records. Irreversible: deletes data with no way back.'
  ),
  'repo admin archive restore': row(
    'R local tool',
    CLICK,
    'Restore an archived record into the config. Changes state that its inverse command restores.'
  ),
  'repo admin autostart disable': row(
    'R target tool',
    CLICK,
    'Disable autostart for a repository (omit name to disable all). Changes state that its inverse command restores.'
  ),
  'repo admin autostart enable': row(
    'R target tool',
    CLICK,
    'Enable autostart for a repository (omit name to enable all). Changes state that its inverse command restores.'
  ),
  'repo admin autostart list': row(
    'R machine tool',
    FREE,
    'List repositories with autostart enabled. Reads only.'
  ),
  'repo admin fsck': row(
    'R machine tool',
    FREE,
    'Check config refs against machine objects. Reads only.'
  ),
  'repo admin orphan delete': row(
    'X machine tool',
    TAP,
    'Delete one orphan repository image by GUID. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'repo admin orphan list': row(
    'R machine tool',
    FREE,
    'List the repository images on a machine and whether each one is an orphan that no config names. Reads only.'
  ),
  'repo admin ownership': row(
    'U target handoff',
    CLICK,
    'Change repository directory ownership UID. Changes the repo in place.'
  ),
  'repo admin template apply': row(
    'U target handoff',
    CLICK,
    'Apply a template to a repository. Changes the repo in place.'
  ),
  'repo admin template list': row('R local tool', FREE, 'List available templates. Reads only.'),
  'repo admin validate': row(
    'R target handoff',
    FREE,
    'Validate repository integrity. Reads only.'
  ),
  'repo branch': row(
    'R source-only handoff',
    CLICK,
    'Create a branch ref pointing at the current commit. Writes something new; the named repo is unchanged.'
  ),
  'repo canary create': row(
    'R target handoff',
    CLICK,
    'Start a canary: run a new image on a share of live traffic. Changes state that its inverse command restores.'
  ),
  'repo canary remove': row(
    'U target handoff',
    DESTRUCTIVE,
    'Tear down a canary. Changes the repo in place.'
  ),
  'repo canary status': row('R local handoff', FREE, 'Show managed canary sets. Reads only.'),
  'repo canary weight': row(
    'R target handoff',
    CLICK,
    "Change a canary's traffic percentage. Changes state that its inverse command restores."
  ),
  'repo cat': row(
    'R target tool',
    FREE,
    'Read a bounded window of a file in a repository to stdout (diagnostics go to stderr). Reads only.'
  ),
  'repo checkout': row(
    'R source-only tool',
    FREE,
    'Clone a commit/branch into a writable working fork instantly. Writes something new; the named repo is unchanged.'
  ),
  'repo commit': row(
    'R source-only tool',
    FREE,
    'Freeze a working fork into a new immutable commit. Writes something new; the named repo is unchanged.'
  ),
  'repo create': row(
    'R target tool',
    CLICK_ON_GRAND,
    'Create a new repository. Makes a new repo; deleting it undoes it.'
  ),
  'repo delete': rowRp(
    'U target tool',
    DESTRUCTIVE,
    'Delete a repository and its data. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo diff': row(
    'R target tool',
    FREE,
    'Git-style file-level diff between two forked repositories (A/M/D/R). Reads only.'
  ),
  'repo down': row(
    'U target tool',
    DESTRUCTIVE,
    'Stop repository Docker containers. Changes the repo in place.'
  ),
  'repo exec': rowRp(
    'U target tool',
    CLICK_ON_GRAND,
    'Run a command inside a repository container. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo expand': rowRp(
    'U target handoff',
    CLICK,
    'Expand a mounted repository online (zero downtime, grow-only). Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo flows': row(
    'R local tool',
    FREE,
    "List a repository's recorded network flows. Reads only."
  ),
  'repo fork': row(
    'R source-only tool',
    FREE,
    'Near-instant fork of a repository (new GUID, own network and domain). Writes something new; the named repo is unchanged.'
  ),
  'repo freeze': row(
    'R target handoff',
    CLICK,
    "Freeze a repository's writes behind a 503 maintenance answer. Changes state that its inverse command restores."
  ),
  'repo gc': row(
    'U machine tool',
    CLICK,
    'Garbage-collect unreachable immutable commits on a machine. Changes the machine in place.'
  ),
  'repo gpu grant': row(
    'R target tool',
    CLICK,
    'Grant a CDI device to a repository. Changes state that its inverse command restores.'
  ),
  'repo gpu revoke': row(
    'R target tool',
    CLICK,
    'Revoke a CDI device from a repository. Changes state that its inverse command restores.'
  ),
  'repo health': row(
    'R target tool',
    FREE,
    "Run the repository's Rediaccfile health() checks and exit 0 (ok), 1 (warning) or 2 (error). Reads only."
  ),
  'repo list': row('R machine tool', FREE, 'List repositories on a machine. Reads only.'),
  'repo log': row(
    'R target tool',
    FREE,
    'Walk the commit history of a fork or commit. Reads only.'
  ),
  'repo logs': row('R target tool', FREE, "Show a repository's container logs. Reads only."),
  'repo merge': rowRp(
    'U target tool',
    TAP_ON_GRAND,
    'Lifecycle-safe merge of a commit/fork into a working fork. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo migrate': rowRp(
    'U target tool',
    CLICK_ON_GRAND,
    'Live-migrate a repository between machines. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo opens': row('R local tool', FREE, "List a repository's recorded file opens. Reads only."),
  'repo policy get': row(
    'R target tool',
    FREE,
    'Show size policy (machine default, repo override, effective). Reads only.'
  ),
  'repo policy set': row(
    'R target tool',
    CLICK,
    'Set size policy fields (machine default, or one repo by ref). Changes state that its inverse command restores.'
  ),
  'repo privilege grant': row(
    'R target tool',
    CLICK,
    "Give a repository's up() and down() more reach. Changes state that its inverse command restores."
  ),
  'repo privilege revoke': row(
    'R target tool',
    CLICK,
    'Withdraw a path or root grant from a repository. Changes state that its inverse command restores.'
  ),
  'repo privilege show': row(
    'R target tool',
    FREE,
    "Show a repository's lifecycle grant. Reads only."
  ),
  'repo promote': rowRp(
    'U target handoff',
    DESTRUCTIVE,
    'Make a validated fork the production repository under its parent name. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo prune': row(
    'U target handoff',
    DESTRUCTIVE,
    "Report and reclaim a repository's Docker storage. Changes the repo in place."
  ),
  'repo pull': rowRp(
    'U target tool',
    TAP_ON_GRAND,
    'Pull repository from another machine. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo push': row(
    'U source-only tool',
    PUSH,
    'Push repository to another machine. Overwrites the copy at its destination.'
  ),
  'repo repair': rowRp(
    'U target handoff',
    CLICK,
    "Run a repository's allowed Rediaccfile repair() functions, then re-check its health. Changes repo data in place; an original needs a recovery point first (R14)."
  ),
  'repo replicate': row(
    'R source-only tool',
    CLICK,
    'Instant read replicas from datastore forks. Writes something new; the named repo is unchanged.'
  ),
  'repo replicate refresh': row(
    'R source-only handoff',
    CLICK,
    'Roll replicas onto a fresh snapshot. Writes something new; the named repo is unchanged.'
  ),
  'repo replicate remove': row(
    'U target tool',
    DESTRUCTIVE,
    'Tear down a replica set. Changes the repo in place.'
  ),
  'repo replicate status': row('R local tool', FREE, 'Show managed replica sets. Reads only.'),
  'repo resize': rowRp(
    'U target handoff',
    DESTRUCTIVE,
    'Resize a repository offline (grow or shrink). Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo route reset': row(
    'R machine tool',
    CLICK,
    "Point a grand repository's routes back at its own containers. Changes state that its inverse command restores."
  ),
  'repo route switch': row(
    'R target tool',
    CLICK,
    "Point a grand repository's routes at one of its forks. Changes state that its inverse command restores."
  ),
  'repo secret get': row(
    'R local tool',
    FREE,
    'Show digest of a secret (value never returned). Reads only.'
  ),
  'repo secret list': row('R local tool', FREE, 'List per-repo secret keys and modes. Reads only.'),
  'repo secret set': row(
    'U local tool',
    CLICK,
    'Set or overwrite a per-repo secret. Changes or removes local state in place.'
  ),
  'repo secret unset': row(
    'U local tool',
    CLICK,
    'Delete a per-repo secret. Changes or removes local state in place.'
  ),
  'repo status': row(
    'R target tool',
    FREE,
    'Get repository status (mount state, Docker daemon running, container count, disk usage). Reads only.'
  ),
  'repo sync download': row(
    'R source-only handoff',
    CLICK,
    'Download files from a repository via rsync. Writes something new; the named repo is unchanged.'
  ),
  'repo sync status': row(
    'R target handoff',
    FREE,
    'Compare local and remote files (dry-run). Reads only.'
  ),
  'repo sync upload': row(
    'U target handoff',
    CLICK,
    'Upload files to a repository via rsync. Changes the repo in place.'
  ),
  'repo thaw': row(
    'R target handoff',
    CLICK,
    'Thaw a frozen repository. Changes state that its inverse command restores.'
  ),
  'repo trim': rowRp(
    'U target tool',
    CLICK,
    'Reclaim free space from repositories back to the pool. Changes repo data in place; an original needs a recovery point first (R14).'
  ),
  'repo tunnel': row(
    'R target handoff',
    CLICK,
    'SSH tunnel to a container port. Changes state that its inverse command restores.'
  ),
  'repo up': row(
    'U target tool',
    CLICK_ON_GRAND,
    'Deploy or update a repository. Changes the repo in place.'
  ),
  serve: row(
    'R machine handoff',
    CLICK,
    'Run as an executor for remote clients. Changes state that its inverse command restores.'
  ),
  'server backup': row(
    'R machine handoff',
    CLICK,
    'Print the recovery bundle (the keys) of an installed server, or write it to a file. Changes state that its inverse command restores.'
  ),
  'server bundle': row(
    'R machine handoff',
    CLICK,
    'Build an offline install bundle. Changes state that its inverse command restores.'
  ),
  'server cert apply': row(
    'R machine handoff',
    CLICK,
    'Move a free-tier server to a delegation certificate from the logged-in account, or from --cert. Changes state that its inverse command restores.'
  ),
  'server cert mint': row(
    'R machine handoff',
    CLICK,
    "Mint a licence certificate for an offline box's request (run online, logged in). Changes state that its inverse command restores."
  ),
  'server install': row(
    'R machine handoff',
    CLICK,
    'Install the account server on a machine. Changes state that its inverse command restores.'
  ),
  'server status': row(
    'R machine tool',
    FREE,
    'Show the health, tier, certificate and image of an installed server. Reads only.'
  ),
  'server upgrade': row(
    'U machine handoff',
    CLICK,
    'Upgrade an installed server, with a rollback fork. Changes the machine in place.'
  ),
  'stack propose': row(
    'R target handoff',
    FREE,
    "Propose stack labels from a repository's running containers. Reads only."
  ),
  'term connect': row(
    'R target handoff',
    CLICK,
    'Open a shell on a machine, or inside a repository with its Docker set up. Changes state that its inverse command restores.'
  ),
  'tools install': row(
    'R local handoff',
    CLICK,
    'Install a pinned, checksum-verified tool. Changes state that its inverse command restores.'
  ),
  'tools list': row(
    'R local handoff',
    FREE,
    'Show installed tools, their versions and sources. Reads only.'
  ),
  update: row(
    'R local handoff',
    CLICK,
    'Check for and apply CLI updates. Changes state that its inverse command restores.'
  ),
  'vault disable': row(
    'U local tool',
    CLICK,
    'Disconnect from remote storage and save config locally. Changes or removes local state in place.'
  ),
  'vault enable': row(
    'R local handoff',
    CLICK,
    'Link this config to remote encrypted storage. Changes state that its inverse command restores.'
  ),
  'vault refresh': row(
    'R local tool',
    CLICK,
    'Force re-fetch config from remote storage. Changes state that its inverse command restores.'
  ),
  'vault restore': row(
    'U local tool',
    CLICK,
    'Publish an earlier version of this config as its newest version. Changes or removes local state in place.'
  ),
  'vault rotate-key': row(
    'U local handoff',
    CLICK,
    'Rotate the organization config-encryption key. Changes or removes local state in place.'
  ),
  'vault status': row('R local tool', FREE, 'Show remote connection status. Reads only.'),
  'vault versions': row(
    'R local tool',
    FREE,
    'List the earlier versions of this config kept on the server. Reads only.'
  ),
  version: row(
    'R local tool',
    FREE,
    'Show the CLI version, channel and active license. Reads only.'
  ),
  'vscode check': row(
    'R local tool',
    FREE,
    'Check VS Code installation and configuration. Reads only.'
  ),
  'vscode cleanup': row(
    'U local tool',
    CLICK,
    'Remove VS Code SSH configurations. Changes or removes local state in place.'
  ),
  'vscode connect': row(
    'R target handoff',
    CLICK,
    'Open VS Code on a machine or inside a repository. Changes state that its inverse command restores.'
  ),
  'vscode expose': row(
    'R target tool',
    CLICK,
    "Expose a repository's VS Code at its public hostname. Changes state that its inverse command restores."
  ),
  'vscode list': row('R local tool', FREE, 'List configured VS Code SSH connections. Reads only.'),
  'vscode serve status': row(
    'R machine tool',
    FREE,
    'Show whether the browser VS Code server is running. Reads only.'
  ),
  'vscode serve stop': row(
    'R machine tool',
    CLICK,
    'Stop the browser VS Code server. Changes state that its inverse command restores.'
  ),
  'vscode unexpose': row(
    'R target tool',
    CLICK,
    "Stop a repository's exposed VS Code. Changes state that its inverse command restores."
  ),
};

/** The canary family and `repo replicate refresh` stay hand-off only until their R34 proofs land (GR27). */
export const HANDOFF_UNTIL_PROVEN: ReadonlySet<string> = new Set([
  'repo canary create',
  'repo canary remove',
  'repo canary status',
  'repo canary weight',
  'repo replicate refresh',
]);

/** The fields of a command the table is checked against: today's two flags and its MCP exclusion. */
export interface ReversibilityInput {
  pathKey: string;
  severity: CommandSeverity;
  /** The MCP `destructive` annotation, when the command carries one. */
  destructive?: boolean;
  mcpExcludeReason?: string;
}

/** Whether today's two flags disagree on a command: severity `caution` but MCP `destructive`. */
export function flagsDisagree(input: ReversibilityInput): boolean {
  return input.severity === 'caution' && input.destructive === true;
}

const CLASS_RANK: Record<ReversibilityClass, number> = { R: 0, U: 1, X: 2 };

/**
 * The row holds apply. Signed, it is the row itself. Unsigned, a command whose flags disagree takes
 * their union: class at least `U` and the destructive tiers (a tap on a grand, a click on a fork).
 */
export function effectiveRow(
  rowOf: ReversibilityRow,
  input: ReversibilityInput,
  signedOff: string | null = REVERSIBILITY_SIGNED_OFF
): ReversibilityRow {
  if (signedOff !== null || !flagsDisagree(input)) return rowOf;
  const cls = CLASS_RANK[rowOf.class] < CLASS_RANK.U ? 'U' : rowOf.class;
  return { ...rowOf, class: cls, permitKind: DESTRUCTIVE };
}

/** The contract's MCP `destructive` annotation derived from the class: `U` and `X` are destructive. */
export function destructiveOfClass(cls: ReversibilityClass): boolean {
  return cls !== 'R';
}

/**
 * The approval an AI-run command needs. A `target` or `source-only` command reads its tier from the
 * named repo's state: `fork` only when its GUID says so, a grand otherwise, and an unresolvable or
 * absent repo counts as a grand. A `machine` or `local` command has one tier. A condition named by
 * the row's `when` replaces the tier when the caller reports it holds.
 */
export function approvalTier(
  rowOf: Pick<ReversibilityRow, 'touches' | 'permitKind'>,
  repo: RepoState | undefined,
  holds: ReadonlySet<ApprovalCondition> = new Set()
): ApprovalTier {
  const { permitKind, touches } = rowOf;
  if (permitKind.when && holds.has(permitKind.when.condition)) return permitKind.when.tier;
  const onRepo = touches === 'target' || touches === 'source-only';
  return onRepo && repo === 'fork' ? permitKind.fork : permitKind.grand;
}

/** The table's `permit` rows: the commands a form may carry on a permit card (GR18's list). */
export function permitRows(
  table: Readonly<Record<string, ReversibilityRow>> = COMMAND_REVERSIBILITY
): string[] {
  return Object.keys(table)
    .filter((pathKey) => table[pathKey]?.aiAccess === 'permit')
    .sort((a, b) => a.localeCompare(b));
}

const TOUCHES: ReadonlySet<string> = new Set(['target', 'source-only', 'machine', 'local']);

/** The rules of Design 5 and R34 a row breaks against its command's flags. */
function flagProblems(input: ReversibilityInput, rowOf: ReversibilityRow, at: string): string[] {
  const problems: string[] = [];
  if (input.severity === 'destructive' && rowOf.class === 'R') {
    problems.push(`${at}: class R, but COMMAND_SEVERITY says destructive`);
  }
  if (input.mcpExcludeReason && rowOf.aiAccess === 'tool') {
    problems.push(`${at}: aiAccess tool, but the command is excluded from MCP`);
  }
  if (HANDOFF_UNTIL_PROVEN.has(input.pathKey) && rowOf.aiAccess !== 'handoff') {
    problems.push(`${at}: must stay aiAccess handoff until its R34 proof lands (GR27)`);
  }
  return problems;
}

/** The rules a row breaks on its own: its tiers, its recovery point and its reason. */
function shapeProblems(rowOf: ReversibilityRow, at: string): string[] {
  const problems: string[] = [];
  const onRepo = rowOf.touches === 'target' || rowOf.touches === 'source-only';
  if (!onRepo && rowOf.permitKind.grand !== rowOf.permitKind.fork) {
    problems.push(`${at}: a ${rowOf.touches} command has one tier, but grand and fork differ`);
  }
  if (rowOf.needsRecoveryPoint && rowOf.touches !== 'target') {
    problems.push(`${at}: needs a recovery point, but does not touch its named repo`);
  }
  if (rowOf.reason.trim() === '' || rowOf.reason.includes('\n')) {
    problems.push(`${at}: the reason must be one non-empty line`);
  }
  return problems;
}

/** The problems of one row against its command; empty when the row is sound. */
function rowProblems(input: ReversibilityInput, rowOf: ReversibilityRow): string[] {
  const at = `COMMAND_REVERSIBILITY["${input.pathKey}"]`;
  if (!TOUCHES.has(rowOf.touches as string)) {
    return [`${at}: no \`touches\` (target, source-only, machine or local)`];
  }
  return [...flagProblems(input, rowOf, at), ...shapeProblems(rowOf, at)];
}

/**
 * Every problem of `table` against `commands`: a command with no row, a row with no command, and
 * each row rule of Design 5 (no `touches`, destructive with class R, MCP-excluded with
 * `aiAccess: tool`, the R34 hand-off rows, one tier for a machine or local command).
 */
export function reversibilityProblems(
  commands: readonly ReversibilityInput[],
  table: Readonly<Record<string, ReversibilityRow>> = COMMAND_REVERSIBILITY
): string[] {
  const problems: string[] = [];
  const known = new Set(commands.map((c) => c.pathKey));
  for (const input of commands) {
    const rowOf = table[input.pathKey];
    if (rowOf === undefined) {
      problems.push(
        `COMMAND_REVERSIBILITY["${input.pathKey}"]: missing; every command needs a row`
      );
      continue;
    }
    problems.push(...rowProblems(input, rowOf));
  }
  for (const pathKey of Object.keys(table)) {
    if (!known.has(pathKey)) {
      problems.push(`COMMAND_REVERSIBILITY["${pathKey}"]: no such command`);
    }
  }
  return problems;
}

/** The signature a file's header `Signed-Off:` line carries, or `null` when it has none. */
export function signedOffOf(source: string): string | null {
  const match = /^ \* Signed-Off: (ASKED:[0-9T:-]+Z)/m.exec(source);
  return match?.[1] ?? null;
}

/** The contract fields of one command's row (the reason stays in this table). */
export function contractReversibility(
  input: ReversibilityInput,
  signedOff: string | null = REVERSIBILITY_SIGNED_OFF
): ContractReversibility | undefined {
  const rowOf = COMMAND_REVERSIBILITY[input.pathKey];
  if (rowOf === undefined) return undefined;
  const { reason: _reason, ...fields } = effectiveRow(rowOf, input, signedOff);
  return fields;
}
