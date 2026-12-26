/**
 * The reversibility rows of the commands serve through vscode: one slice of COMMAND_REVERSIBILITY, in key order.
 * command-reversibility-table.ts assembles the slices and command-reversibility.ts holds the rules.
 */

import {
  CLICK,
  FREE,
  type ReversibilityRow,
  row,
  TAP,
  withOptions,
} from './command-reversibility-builders.js';

export const ROWS_S_V: Readonly<Record<string, ReversibilityRow>> = {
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
