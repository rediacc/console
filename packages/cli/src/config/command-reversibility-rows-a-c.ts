/**
 * The reversibility rows of the commands advisory through config: one slice of COMMAND_REVERSIBILITY, in key order.
 * command-reversibility-table.ts assembles the slices and command-reversibility.ts holds the rules.
 */

import {
  CLICK,
  CLICK_ON_GRAND,
  FREE,
  PRUNE,
  type ReversibilityRow,
  row,
  rowRp,
  TAP,
  TAP_ON_GRAND,
  withOptions,
} from './command-reversibility-builders.js';

export const ROWS_A_C: Readonly<Record<string, ReversibilityRow>> = {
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
    'R local handoff',
    CLICK,
    'Authenticate via browser or API token. Changes state that its inverse command restores.'
  ),
  'auth logout': row(
    'U local handoff',
    CLICK,
    'Clear stored subscription token. Changes or removes local state in place.'
  ),
  'auth register': row(
    'R local handoff',
    CLICK,
    'Create an account in the browser (email pre-filled) and log in. Changes state that its inverse command restores.'
  ),
  'auth status': row(
    'R local handoff',
    FREE,
    'Show the identity, account server and token of this device. Reads only.'
  ),
  'auth token': row(
    'R local handoff',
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
    TAP,
    'Remove the declared policy, so the plan or server default applies again. Changes or removes local state in place.'
  ),
  'backup retention preview': row(
    'R local tool',
    FREE,
    'Show which snapshots the next sweep would delete and the space it would free. Reads only.'
  ),
  'backup retention set': row(
    'U local handoff',
    TAP,
    'Declare how many snapshots to keep. Changes or removes local state in place.'
  ),
  'backup run': row(
    'R source-only tool',
    CLICK,
    'Run a backup now. Writes something new; the named repo is unchanged.'
  ),
  'backup schedule': row(
    'R machine permit',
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
  'backup store key remove': row(
    'U local never',
    TAP,
    "Remove the delete key of a customer's own backup store from the config. Changes or removes local state in place."
  ),
  'backup store key set': row(
    'U local never',
    TAP,
    "Save the delete key of a customer's own backup store in the config. Changes or removes local state in place."
  ),
  'backup strategy bind': row(
    'R local permit',
    CLICK,
    'Bind a backup strategy to a machine so its schedule is deployed there. Changes state that its inverse command restores.'
  ),
  'backup strategy list': row('R local tool', FREE, 'List all backup strategies. Reads only.'),
  'backup strategy remove': row(
    'U local handoff',
    TAP,
    'Remove a backup strategy or destination. Changes or removes local state in place.'
  ),
  'backup strategy set': withOptions(
    row(
      'R local permit',
      CLICK,
      'Create or update a backup strategy. Changes state that its inverse command restores.'
    ),
    {
      options: ['retention'],
      class: 'U',
      severity: 'destructive',
      permitKind: CLICK,
      reason: 'The server deletes the stored snapshots the new rule does not keep.',
    }
  ),
  'backup strategy show': row('R local tool', FREE, 'Show backup strategy details. Reads only.'),
  'backup strategy unbind': row(
    'R local permit',
    CLICK,
    'Unbind a backup strategy from a machine. Changes state that its inverse command restores.'
  ),
  'backup toc-key sync': row(
    'U machine tool',
    TAP,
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
  'backup verify': withOptions(
    row(
      'R target tool',
      FREE,
      "Verify a repository's backup anchor against the backup store. Reads only."
    ),
    {
      options: ['restore-test'],
      class: 'R',
      severity: 'caution',
      permitKind: CLICK,
      reason: 'Restores a copy under a name of its own, compares it and deletes it again.',
    }
  ),
  'blueprint install': row(
    'R machine permit',
    CLICK,
    'Install a tested app in a new repository. Makes a new repo; deleting it undoes it.'
  ),
  'blueprint list': row('R local tool', FREE, 'List the apps that can be installed. Reads only.'),
  'blueprint publish': row(
    'U target permit',
    TAP,
    'Make an installed app public. Changes the repo in place.'
  ),
  'blueprint show': row('R local tool', FREE, 'Show one app and its questions. Reads only.'),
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
    TAP,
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
    TAP,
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
    'R local handoff',
    FREE,
    'Read a single config value by JSON Pointer. Reads only.'
  ),
  'config field list': row(
    'R local handoff',
    FREE,
    'List every registered sensitivity pointer template with its kind and commit/encrypt policy. Reads only.'
  ),
  'config field rotate': row(
    'U local handoff',
    TAP,
    'Rotate a sensitive value without --current. Changes or removes local state in place.'
  ),
  'config field set': row(
    'U local handoff',
    CLICK,
    'Write a config value at a JSON Pointer. Changes or removes local state in place.'
  ),
  'config field unset': row(
    'U local handoff',
    TAP,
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
    'R local handoff',
    TAP,
    'Change the master password of a config. Changes state that its inverse command restores.'
  ),
  'config master-password remove': row(
    'U local handoff',
    TAP,
    'Remove the master password from a config. Changes or removes local state in place.'
  ),
  'config master-password set': row(
    'R local handoff',
    TAP,
    'Set a master password on a config. Changes state that its inverse command restores.'
  ),
  'config prune': withOptions(
    row(
      'U local tool',
      PRUNE,
      'Sweep stale leftovers from the local config file. Changes or removes local state in place.'
    ),
    {
      options: ['purge-archived', 'orphan-repos'],
      class: 'X',
      severity: 'destructive',
      permitKind: TAP,
      reason:
        'Deletes the disk keys of repositories, and without its key a repository or a backup of it never opens again.',
    }
  ),
  'config reconcile': row(
    'U machine tool',
    CLICK,
    'Rebuild runtime state from machine truth. Changes the machine in place.'
  ),
  'config recover': row(
    'U local handoff',
    TAP,
    'Restore config from backup (.bak) file. Changes or removes local state in place.'
  ),
  'config seal off': row(
    'R local handoff',
    CLICK,
    'Opt a config out of sealing and keep its secrets in plaintext. Changes state that its inverse command restores.'
  ),
  'config seal on': row(
    'R local handoff',
    CLICK,
    'Seal a remote-enabled config under an OS keyring key. Changes state that its inverse command restores.'
  ),
  'config seal status': row('R local handoff', FREE, 'Show the seal mode of a config. Reads only.'),
  'config set': row(
    'R local handoff',
    CLICK,
    'Set a default value (language, datastore-size, prune-grace-days). Changes state that its inverse command restores.'
  ),
  'config show': row('R local tool', FREE, 'Show current config details. Reads only.'),
  'config ssh remove': row(
    'U local handoff',
    TAP,
    'Remove SSH key from the current config. Changes or removes local state in place.'
  ),
  'config ssh set': row(
    'U local handoff',
    TAP,
    'Set SSH key for the current config. Replaces the key it holds.'
  ),
  'config ssh show': row(
    'R local handoff',
    FREE,
    'Show current SSH key configuration. Reads only.'
  ),
};
