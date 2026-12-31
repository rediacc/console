/**
 * The remote side of a file transfer into a repository that has no SSH key of its own.
 *
 * A transfer through a repository's key is confined to the repository by the key's line on the machine. A repository without a key, and the folder of a cluster's repository, are reached with the key of the machine: there rsync starts `renet repository transfer`, which checks the same arguments and runs rsync in the same sandbox. There is no way around it: an engine that does not know the command is a refusal, never a transfer without the sandbox.
 */

import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/client.js';
import { shellQuote } from '../../utils/shell-quote.js';
import type { RenetAccess } from '../renet/renet-execution.js';
import { renetHold, renetHoldReason } from '../renet/renet-upload-decision.js';

/** Which repository: the GUID of one with a mount of its own, or the folder of one in a cluster. */
export type TransferTarget = { guid: string } | { clusterFolder: string };

/** A flag only this command has: a parent command prints its own help for a word it does not know, with exit 0. */
const OWN_FLAG = '--cluster-folder';

/** What rsync starts on the machine, for `--rsync-path`. */
export function transferCommand(
  renetPath: string,
  target: TransferTarget,
  datastore: string
): string {
  const which =
    'guid' in target
      ? `--guid ${shellQuote(target.guid)}`
      : `${OWN_FLAG} ${shellQuote(target.clusterFolder)}`;
  return `sudo ${shellQuote(renetPath)} repository transfer ${which} --datastore ${shellQuote(datastore)} --`;
}

/** Why the machine still runs an engine without the command. */
function whyOlder(access: RenetAccess): string {
  if (renetHold() !== null) return renetHoldReason();
  return access === 'read-only' ? t('errors.sync.readNeverUpdates') : renetHoldReason();
}

/** Refuses when the engine on the machine does not know the command, and says why it was not updated. */
export async function assertTransferCommand(
  sftp: Pick<SFTPClient, 'execStreaming'>,
  renetPath: string,
  machine: string,
  access: RenetAccess
): Promise<void> {
  let said = '';
  const take = (data: Buffer): void => {
    said += data.toString();
  };
  await sftp.execStreaming(`${shellQuote(renetPath)} repository transfer --help 2>&1`, {
    onStdout: take,
    onStderr: take,
  });
  if (said.includes(OWN_FLAG)) return;
  throw new Error(t('errors.sync.engineTooOld', { machine, reason: whyOlder(access) }));
}
