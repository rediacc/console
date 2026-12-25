/**
 * The reversibility rows of the commands datastore through provider: one slice of COMMAND_REVERSIBILITY, in key order.
 * command-reversibility-table.ts assembles the slices and command-reversibility.ts holds the rules.
 */

import {
  CLICK,
  FIRST_LOGIN,
  FREE,
  type ReversibilityRow,
  row,
  TAP,
} from './command-reversibility-builders.js';

export const ROWS_D_P: Readonly<Record<string, ReversibilityRow>> = {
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
    FIRST_LOGIN,
    'Add a machine to the current config. Changes state that its inverse command restores; with a password it also puts a key on the machine, which needs a tap.'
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
  'machine fingerprint': row(
    'R machine handoff',
    FREE,
    'Show the SSH host key fingerprints of an address. Reads only.'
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
  'plan machines extra': row(
    'R local tool',
    CLICK,
    'Choose which machine counts as the extra one. Changes state that its inverse command restores.'
  ),
  'plan machines list': row('R local tool', FREE, 'List the machines of the plan. Reads only.'),
  'plan machines remove': row(
    'R local tool',
    CLICK,
    'Take a machine off the plan. Changes state that its inverse command restores.'
  ),
  'plan machines undo': row(
    'R local tool',
    CLICK,
    'Take the removal of a machine back. Changes state that its inverse command restores.'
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
};
