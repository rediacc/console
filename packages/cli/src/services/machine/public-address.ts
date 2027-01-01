/**
 * Which addresses the HOSTED executor may connect to for a first contact (`machine fingerprint`, `machine add`): public ones only, so nobody maps its
 * network with it. The rule is the one of the reachability probe (workers/proxy/src/reachability.ts):
 * port 25 is refused, a name is resolved first, EVERY address it answers must be public, and the
 * connection goes to a checked address, never to the name, so a second lookup cannot answer differently.
 * The address ranges are the shared list of the OAuth fetch guard.
 */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPrivateAddress } from '@rediacc/shared/mcp-host/oauth/ssrf';
import { currentExecutorPrincipal } from '../account/executor-principal.js';
import { currentRequestContext } from '../core/request-context.js';

const SMTP_PORT = 25;

const lookupAll = async (name: string): Promise<string[]> =>
  (await lookup(name, { all: true })).map((answer) => answer.address);

/**
 * Whether the hosted executor runs this command. It names a principal for every request; a daemon on a
 * customer's own server either names none or a `sealed` one, and it may reach its own network.
 */
function servedByHostedExecutor(): boolean {
  if (currentRequestContext() === undefined) return false;
  const principal = currentExecutorPrincipal();
  return principal !== undefined && principal.sealed !== true;
}

/** The address to connect to for `host`, or undefined when it is not public, does not resolve, or the port is refused. */
async function publicAddressOf(host: string, port: number): Promise<string | undefined> {
  if (port === SMTP_PORT) return undefined;
  const bare = host.replace(/^\[(.*)\]$/, '$1');
  const addresses = isIP(bare) ? [bare] : await lookupAll(bare).catch(() => []);
  return addresses.some(isPrivateAddress) ? undefined : addresses[0];
}

/**
 * The address a command may connect to for `host`: `host` itself in a terminal and on a daemon, the
 * checked public address on the hosted executor, undefined when that executor may not reach it.
 */
export function reachableAddress(host: string, port: number): Promise<string | undefined> {
  return servedByHostedExecutor() ? publicAddressOf(host, port) : Promise.resolve(host);
}
