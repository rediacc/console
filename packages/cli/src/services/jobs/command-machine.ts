/** The machine that a command is about, read from its arguments and the config. The finished-while-away notice asks (finished-notice.ts). */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import { parseRef } from '@rediacc/shared/ref';
import type { Command } from 'commander';
import { configService } from '../config/config-resources.js';
import { paramsFromCommand, positionalsFromCommand } from '../executor/proxy-command.js';
import { machineOf } from '../repo/machine-of.js';

type Bag = Record<string, unknown>;

function named(bag: Bag, key: string | null | undefined): string | undefined {
  const value = key ? bag[key] : undefined;
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** `shop`, `shop:test`, `shop@m1`, or the machine itself where a command takes either. */
async function machineOfRef(ref: string): Promise<string | undefined> {
  const machines = (await configService.getCurrent())?.resources?.machines ?? {};
  if (ref in machines) return ref;
  const { name, tag, place } = parseRef(ref);
  if (place !== undefined && place in machines) return place;
  const repository = await configService.getRepository(tag === undefined ? name : `${name}:${tag}`);
  return machineOf(repository?.placement);
}

/** Undefined when the command names no machine, or the config does not say which one it is. */
export async function machineOfCommand(
  entry: ContractCommand | undefined,
  command: Command
): Promise<string | undefined> {
  if (!entry) return undefined;
  try {
    const params = paramsFromCommand(entry, command);
    const positionals = positionalsFromCommand(entry, command);
    const ofKind = (kind: string) =>
      named(positionals, entry.positionals.find((positional) => positional.kind === kind)?.name);
    const machine = named(params, entry.machineOption) ?? ofKind('machine');
    if (machine) return machine;
    const datastore = ofKind('datastore-ref');
    if (datastore) return await machineOf({ datastore });
    const ref = ofKind('target') ?? ofKind('repo-ref') ?? named(params, entry.repoOption);
    return ref === undefined ? undefined : await machineOfRef(ref);
  } catch {
    return undefined;
  }
}
