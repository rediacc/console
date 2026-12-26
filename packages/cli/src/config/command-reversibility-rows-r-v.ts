/**
 * The reversibility rows of the commands repo through vscode: one slice of COMMAND_REVERSIBILITY, in key order.
 * command-reversibility-table.ts assembles the slices and command-reversibility.ts holds the rules.
 */

import {
  CLICK,
  CLICK_ON_GRAND,
  DESTRUCTIVE,
  FREE,
  PROVISIONS,
  PUSH,
  type ReversibilityRow,
  row,
  rowRp,
  TAP,
  TAP_ON_GRAND,
  withOptions,
} from './command-reversibility-builders.js';

export const ROWS_R_V: Readonly<Record<string, ReversibilityRow>> = {
  'repo admin archive list': row(
    'R local handoff',
    FREE,
    'List archived repository records. Reads only.'
  ),
  'repo admin archive purge': row(
    'X local handoff',
    TAP,
    'Permanently delete archived records. Irreversible: deletes data with no way back.'
  ),
  'repo admin archive restore': row(
    'R local handoff',
    CLICK,
    'Restore an archived record into the config. Changes state that its inverse command restores.'
  ),
  'repo admin autostart disable': row(
    'R target tool',
    CLICK,
    'Disable autostart for a repository (omit name to disable all). Changes state that its inverse command restores.'
  ),
  'repo admin autostart enable': row(
    'R target handoff',
    CLICK,
    'Enable autostart for a repository (omit name to enable all). Changes state that its inverse command restores.'
  ),
  'repo admin autostart list': row(
    'R machine handoff',
    FREE,
    'List repositories with autostart enabled. Reads only.'
  ),
  'repo admin fsck': row(
    'R machine tool',
    FREE,
    'Check config refs against machine objects. Reads only.'
  ),
  'repo admin orphan adopt': row(
    'R local handoff',
    CLICK,
    'Make a config entry for a disk that no config names, with the disk key of another repository. Changes state that its inverse command restores.'
  ),
  'repo admin orphan delete': row(
    'X machine handoff',
    TAP,
    'Delete one orphan repository image by GUID. Irreversible: a machine, cluster or datastore change, or money.'
  ),
  'repo admin orphan list': row(
    'R machine handoff',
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
  'repo admin template list': row('R local handoff', FREE, 'List available templates. Reads only.'),
  'repo admin validate': row(
    'R target handoff',
    FREE,
    'Validate repository integrity. Reads only.'
  ),
  'repo import-check': row(
    'R machine handoff',
    FREE,
    'Check an app outside Rediacc and print how it would move into a repository. Reads only.'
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
    'R target handoff',
    CLICK,
    'Grant a CDI device to a repository. Changes state that its inverse command restores.'
  ),
  'repo gpu revoke': row(
    'R target handoff',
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
  'repo migrate': withOptions(
    rowRp(
      'U target tool',
      CLICK_ON_GRAND,
      'Move a repository to another machine with a short stop. Changes repo data in place; an original needs a recovery point first (R14).'
    ),
    PROVISIONS
  ),
  'repo opens': row('R local tool', FREE, "List a repository's recorded file opens. Reads only."),
  'repo policy get': row(
    'R target handoff',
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
    'R target handoff',
    CLICK,
    'Withdraw a path or root grant from a repository. Changes state that its inverse command restores.'
  ),
  'repo privilege show': row(
    'R target handoff',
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
  'repo push': withOptions(
    row(
      'U source-only tool',
      PUSH,
      'Push repository to another machine. Overwrites the copy at its destination.'
    ),
    PROVISIONS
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
    'R machine handoff',
    CLICK,
    "Point a grand repository's routes back at its own containers. Changes state that its inverse command restores."
  ),
  'repo route switch': row(
    'R target handoff',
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
    'U local handoff',
    CLICK,
    'Set or overwrite a per-repo secret. Changes or removes local state in place.'
  ),
  'repo secret unset': row(
    'U local handoff',
    CLICK,
    'Delete a per-repo secret. Changes or removes local state in place.'
  ),
  'repo status': row(
    'R target tool',
    FREE,
    'Get repository status (mount state, Docker daemon running, container count, disk usage). Reads only.'
  ),
  'repo sync download': withOptions(
    row(
      'R source-only handoff',
      CLICK,
      'Download files from a repository via rsync. Writes something new; the named repo is unchanged.'
    ),
    {
      options: ['mirror'],
      class: 'U',
      severity: 'destructive',
      permitKind: DESTRUCTIVE,
      reason: 'Deletes the local files the repository does not have.',
    }
  ),
  'repo sync status': row(
    'R target handoff',
    FREE,
    'Compare local and remote files (dry-run). Reads only.'
  ),
  'repo sync upload': withOptions(
    row(
      'U target handoff',
      CLICK,
      'Upload files to a repository via rsync. Changes the repo in place.'
    ),
    {
      options: ['mirror'],
      class: 'U',
      severity: 'destructive',
      permitKind: DESTRUCTIVE,
      reason: 'Deletes the files of the repository that are not in the local directory.',
    }
  ),
  'repo thaw': row(
    'R target handoff',
    CLICK,
    'Thaw a frozen repository. Changes state that its inverse command restores.'
  ),
  'repo trim': withOptions(
    rowRp(
      'U target tool',
      CLICK,
      'Reclaim free space from repositories back to the pool. Changes repo data in place; an original needs a recovery point first (R14).'
    ),
    {
      options: ['docker-volumes'],
      class: 'U',
      severity: 'destructive',
      permitKind: DESTRUCTIVE,
      reason: 'Deletes the Docker volumes no container uses, with the data in them.',
    }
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
    'X machine handoff',
    TAP,
    'Print the recovery bundle (the keys) of an installed server, or write it to a file. A key that got out cannot be taken back.'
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
    "Mint a license certificate for an offline box's request (run online, logged in). Changes state that its inverse command restores."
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
  'telemetry off': row(
    'R local handoff',
    CLICK,
    'Stop sending usage data from this device. Changes state that its inverse command restores.'
  ),
  'telemetry on': row(
    'R local handoff',
    CLICK,
    'Allow usage data from this device again. Changes state that its inverse command restores.'
  ),
  'telemetry status': row(
    'R local handoff',
    FREE,
    'Show whether usage data is sent, and why. Reads only.'
  ),
  'term connect': row(
    'U target handoff',
    CLICK,
    'Open a shell on a machine, or inside a repository with its Docker set up. The shell can change anything there.'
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
    'U local handoff',
    CLICK,
    'Disconnect from remote storage and save config locally. Changes or removes local state in place.'
  ),
  'vault enable': withOptions(
    row(
      'R local handoff',
      CLICK,
      'Link this config to remote encrypted storage. Changes state that its inverse command restores.'
    ),
    {
      options: ['force'],
      class: 'U',
      severity: 'destructive',
      permitKind: CLICK,
      reason: 'Replaces differing local content with the copy of the server, without a question.',
    }
  ),
  'vault refresh': row(
    'R local handoff',
    CLICK,
    'Force re-fetch config from remote storage. Changes state that its inverse command restores.'
  ),
  'vault restore': row(
    'U local handoff',
    CLICK,
    'Publish an earlier version of this config as its newest version. Changes or removes local state in place.'
  ),
  'vault rotate-key': row(
    'U local handoff',
    CLICK,
    'Rotate the organization config-encryption key. Changes or removes local state in place.'
  ),
  'vault status': row('R local handoff', FREE, 'Show remote connection status. Reads only.'),
  'vault versions': row(
    'R local handoff',
    FREE,
    'List the earlier versions of this config kept on the server. Reads only.'
  ),
  version: row(
    'R local tool',
    FREE,
    'Show the CLI version, channel and active license. Reads only.'
  ),
  'vscode check': row(
    'R local handoff',
    FREE,
    'Check VS Code installation and configuration. Reads only.'
  ),
  'vscode cleanup': row(
    'U local handoff',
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
  'vscode list': row(
    'R local handoff',
    FREE,
    'List configured VS Code SSH connections. Reads only.'
  ),
  'vscode serve status': row(
    'R machine handoff',
    FREE,
    'Show whether the browser VS Code server is running. Reads only.'
  ),
  'vscode serve stop': row(
    'R machine handoff',
    CLICK,
    'Stop the browser VS Code server. Changes state that its inverse command restores.'
  ),
  'vscode unexpose': row(
    'R target handoff',
    CLICK,
    "Stop a repository's exposed VS Code. Changes state that its inverse command restores."
  ),
};
