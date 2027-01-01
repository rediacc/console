/**
 * Whose servers an OpenTofu state folder holds. The folder is found by the machine's or cluster's name alone, so two
 * configs on one computer that use the same name share it, and an `apply` there can replace the other config's server.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stateMismatch } from '../../utils/cli-exit-error.js';

/** The config that provisioned into the folder, by id. A folder from before this file was written has none. */
const OWNER_FILE = 'rdc-owner.json';

/** The text of a file in the folder, or undefined when it does not exist. Any other failure throws. */
async function readOptional(dir: string, file: string): Promise<string | undefined> {
  try {
    return await readFile(join(dir, file), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

interface TofuState {
  outputs?: Partial<Record<string, { value?: unknown }>>;
  resources?: { mode?: string; name?: string }[];
}

/** The server addresses of a state. */
function addressesOf(state: TofuState): string[] {
  return Object.entries(state.outputs ?? {})
    .filter(([name, output]) => /^ipv4(_|$)/.test(name) && output?.value)
    .map(([, output]) => String(output?.value));
}

/** The id of the config that provisioned into the folder, or undefined when the folder does not say. */
export async function stateOwner(dir: string): Promise<string | undefined> {
  const text = await readOptional(dir, OWNER_FILE);
  return text === undefined ? undefined : (JSON.parse(text) as { configId: string }).configId;
}

/** What the folder holds that is not this config's, or undefined when nothing is. Reads only. */
async function foreignContent(
  dir: string,
  configId: string,
  ownAddresses: string[]
): Promise<string | undefined> {
  const text = await readOptional(dir, 'terraform.tfstate');
  if (text === undefined) return undefined;
  const state = JSON.parse(text) as TofuState;
  const addresses = addressesOf(state);
  if (addresses.length === 0 && !state.resources?.length) return undefined;

  const owner = await stateOwner(dir);
  // This config's own run that stopped halfway may hold servers that never reached the config.
  const unfinished = owner === configId && ownAddresses.every((ip) => addresses.includes(ip));
  const placed = addresses.length > 0 && addresses.every((ip) => ownAddresses.includes(ip));
  const ours = unfinished || (placed && (owner ?? configId) === configId);
  return ours ? undefined : addresses.join(', ') || '-';
}

/**
 * Refuse to provision into a folder whose state holds servers of another config, or servers nobody can place. An
 * unreadable state counts as such.
 */
export async function assertStateFolderOwn(
  dir: string,
  own: { configId: string; addresses: string[] },
  refusal: (found: string) => string
): Promise<void> {
  let foreign: string | undefined;
  try {
    foreign = await foreignContent(dir, own.configId, own.addresses);
  } catch (error) {
    foreign = error instanceof Error ? error.message : String(error);
  }
  if (foreign !== undefined) throw stateMismatch(refusal(foreign));
}

/** The names of the resources a state holds, or undefined when the folder has no state. An unreadable one throws. */
export async function stateResources(dir: string): Promise<string[] | undefined> {
  const text = await readOptional(dir, 'terraform.tfstate');
  if (text === undefined) return undefined;
  const { resources = [] } = JSON.parse(text) as TofuState;
  return resources.filter((r) => r.mode !== 'data').map((r) => r.name ?? '');
}

/** Note in the folder which config provisions into it. Written before the first `apply`. */
export async function recordStateOwner(dir: string, configId: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(join(dir, OWNER_FILE), `${JSON.stringify({ configId })}\n`, { mode: 0o600 });
}
