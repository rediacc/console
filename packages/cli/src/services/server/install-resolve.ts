/**
 * What an install settles before its first step: the machine it targets (a configured one, or a
 * brought one registered on the spot) and the record it continues or starts (split out of
 * install.ts).
 */

import { t } from '../../i18n/index.js';
import type { MachineConfig } from '../../types/index.js';
import { ValidationError } from '../../utils/errors.js';
import { promptRequiresTTY, type ServerPrompts } from '../../utils/server-prompts.js';
import { configService } from '../config/config-resources.js';
import { addExistingMachine } from '../machine/add-existing.js';
import { type InstallOptions } from './install-options.js';
import { defaultMachineName, type Plan } from './install-plan.js';
import { type ServerRecord } from './state.js';

/** The record this run continues (or starts), refused on another machine or a finished free-tier install. */
export function openInstallRecord(
  earlier: ServerRecord | undefined,
  plan: Plan,
  tlsCa: string | undefined
): ServerRecord {
  if (earlier && earlier.machine !== plan.machine) {
    throw new ValidationError(
      t('commands.server.errors.otherMachine', {
        domain: plan.domain,
        machine: earlier.machine,
      })
    );
  }
  if (earlier?.licence === 'free') {
    if (earlier.steps.owner) {
      throw new ValidationError(
        t('commands.server.errors.freeTierInstalled', { domain: plan.domain })
      );
    }
    // An unfinished install recorded on the free tier: its licence step runs again, for a cert.
    delete earlier.steps.licence;
    delete earlier.licence;
  }
  const record = earlier ?? {
    domain: plan.domain,
    storeDomain: plan.storeDomain,
    machine: plan.machine,
    repo: plan.repo,
    steps: {},
  };
  Object.assign(record, {
    storeDomain: plan.storeDomain,
    repo: plan.repo,
    owner: plan.owner,
    tls: plan.tls,
    image: plan.image,
    ...(tlsCa ? { tlsCa } : {}),
  });
  return record;
}

export async function resolveInstallMachine(
  opts: InstallOptions,
  prompts: ServerPrompts,
  interactive: boolean
): Promise<{ name: string; config: MachineConfig }> {
  const configured = await configService.listMachines();
  const pick = (name: string) => {
    const config = configured.find((m) => m.name === name)?.config;
    if (!config) {
      throw new ValidationError(t('commands.server.errors.machineUnknown', { machine: name }));
    }
    return { name, config };
  };

  if (opts.machine) return pick(opts.machine);
  if (opts.ip) {
    if (!opts.user) throw promptRequiresTTY('--user');
    return registerExisting(
      opts.name ?? defaultMachineName(opts.ip),
      opts.ip,
      opts.user,
      opts.port
    );
  }
  if (!interactive) throw promptRequiresTTY('[machine] | --ip --user');
  const answer = await prompts.machine(configured.map((m) => m.name));
  if (answer.kind === 'existing') return pick(answer.name);
  return registerExisting(answer.name, answer.ip, answer.user, String(answer.port));
}

/** Register a brought machine; one already registered under that name must be the same address. */
async function registerExisting(
  name: string,
  ip: string,
  user: string,
  port?: string
): Promise<{ name: string; config: MachineConfig }> {
  const existing = (await configService.listMachines()).find((m) => m.name === name);
  if (existing) {
    if (existing.config.ip !== ip) {
      throw new ValidationError(
        t('commands.server.errors.machineNameTaken', { machine: name, ip: existing.config.ip })
      );
    }
    return { name, config: existing.config };
  }
  const config = await addExistingMachine(name, { ip, user, ...(port ? { port } : {}) });
  return { name, config };
}
