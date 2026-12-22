/**
 * `rdc machine enrol <machine>`: first contact with a machine (agent/plans/PLAN-machine-access-approvals.md
 * MA15). One password login installs the org's trust line through renet and pins the host key; the
 * password is sensitive: it comes from the environment variable --password-env names or from a hidden
 * prompt, never from argv, and it is taken once and never written anywhere.
 */

import { readFile } from 'node:fs/promises';
import { DEFAULTS } from '@rediacc/shared/config';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import {
  type EnrolDeps,
  type EnrolInput,
  type EnrolRole,
  enrolMachine,
  type PasswordTake,
} from '../../services/machine/enrol.js';
import { connectWithPassword } from '../../services/machine/enrol-session.js';
import { handleError, ValidationError } from '../../utils/errors.js';
import { scanHostKeys } from '../../utils/host-keys.js';
import { askPassword } from '../../utils/prompt.js';

interface EnrolOptions {
  passwordEnv?: string;
  user: string;
  role: EnrolRole;
  noticeFile?: string;
}

/** A password that can be taken once: the resolved value, then nothing. */
function onceTaker(value: string | undefined): () => PasswordTake {
  let remaining = value;
  return () => {
    if (remaining === undefined || remaining === '') {
      return { ok: false, message: t('commands.machine.enrol.passwordMissing') };
    }
    const taken = remaining;
    remaining = undefined;
    return { ok: true, value: taken };
  };
}

/** The password from the variable --password-env names, else a hidden prompt; never argv. */
export function passwordFrom(
  options: Pick<EnrolOptions, 'passwordEnv'>
): Promise<string | undefined> {
  if (options.passwordEnv !== undefined) return Promise.resolve(process.env[options.passwordEnv]);
  if (!process.stdin.isTTY) return Promise.resolve(undefined);
  return askPassword(t('commands.machine.enrol.passwordPrompt'));
}

function depsFor(options: EnrolOptions, password: string | undefined): EnrolDeps {
  let scanned = '';
  return {
    takePassword: onceTaker(password),
    scanHostKey: async (host, port) => {
      scanned = await scanHostKeys(host, port);
      return scanned;
    },
    recordHostKey: (machine, lines) => configService.updateMachine(machine, { knownHosts: lines }),
    fetchNotice: () => {
      if (!options.noticeFile) {
        throw new ValidationError(t('commands.machine.enrol.noticeMissing'));
      }
      return readFile(options.noticeFile, 'utf8');
    },
    connect: (target, password) => connectWithPassword(target, password, scanned),
    raiseApproval: () => Promise.reject(new Error(t('commands.machine.enrol.approvalUnavailable'))),
    log: (line) => outputService.info(line),
  };
}

export function registerEnrolCommand(machine: Command): void {
  machine
    .command('enrol')
    .argument('<machine>', t('options.name'))
    .summary(t('commands.machine.enrol.descriptionShort'))
    .description(t('commands.machine.enrol.description'))
    .option('--password-env <var>', t('commands.machine.enrol.optionPasswordEnv'))
    .option('--user <user>', t('commands.machine.enrol.optionUser'), 'root')
    .option('--role <role>', t('commands.machine.enrol.optionRole'), 'admin')
    .option('--notice-file <path>', t('commands.machine.enrol.optionNoticeFile'))
    .action(async (name: string, options: EnrolOptions) => {
      try {
        const config = await configService.getLocalMachine(name);
        const input: EnrolInput = {
          machine: name,
          host: config.ip,
          port: config.port ?? DEFAULTS.SSH.PORT,
          user: options.user,
          role: options.role,
        };
        const result = await enrolMachine(depsFor(options, await passwordFrom(options)), input);
        if (result.status === 'enrolled') {
          outputService.success(t('commands.machine.enrol.success', { name }));
        } else {
          outputService.info(t('commands.machine.enrol.pending', { id: result.requestId }));
        }
      } catch (error) {
        handleError(error);
      }
    });
}
