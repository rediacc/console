/** The person at this terminal is asked for the passkey of a run that goes through `--proxy` (services/approval/relayed-tap.ts). */

import { hostname } from 'node:os';
import { accountRelayedRequestServer } from '../services/approval/action-request-client.js';
import { type ApprovedRun, askForRun, type RelayedAsk } from '../services/approval/relayed-tap.js';
import { currentRequestContext, writeStderr } from '../services/core/request-context.js';
import { openActiveRemote } from '../services/executor/proxy-slice-store.js';
import { isAgentEnvironment } from './agent-guard.js';
import { isPersonAtTerminal } from './command-policy.js';

/** The approved run; undefined inside a command service, where an AI runs the command, and where nobody can read the link. */
export async function askPersonForRun(ask: RelayedAsk): Promise<ApprovedRun | undefined> {
  if (currentRequestContext() || isAgentEnvironment() || !isPersonAtTerminal()) return undefined;
  const deviceLabel = hostname();
  const { remote } = await openActiveRemote();
  return askForRun(ask, {
    server: accountRelayedRequestServer(),
    requester: { id: remote.storageKeyId, label: deviceLabel, deviceLabel },
    write: (line) => writeStderr(`${line}\n`),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  });
}
