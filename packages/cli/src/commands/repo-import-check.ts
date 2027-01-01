/**
 * `rdc repo import-check [-m <machine> | --path <dir>] [--to <machine>]`: a read-only check of an app that
 * runs somewhere else, with the steps that would bring it into a repository. It writes no file, runs
 * no step and changes nothing on the source (services/import-check/collect-script.ts).
 */

import { promises as fs } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { checkAcceptance } from '../services/import-check/accept.js';
import { collectFacts } from '../services/import-check/facts.js';
import { unseen } from '../services/import-check/notes.js';
import type { SourceAddress } from '../services/import-check/plan.js';
import { renderReport } from '../services/import-check/render.js';
import { type CheckOptions, checkFacts } from '../services/import-check/report.js';
import { checkTree, windowsChecklist } from '../services/import-check/source-tree.js';
import type { ImportReport } from '../services/import-check/types.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { assertMachineExists } from './_validate.js';

interface ImportCheckCliOptions {
  machine?: string;
  path?: string;
  to?: string;
}

async function addressOf(machine: string | undefined): Promise<SourceAddress> {
  if (machine === undefined) return {};
  const { ip, user, port } = await configService.getLocalMachine(machine);
  return {
    ssh: `${user}@${ip}`,
    ...(port === undefined ? {} : { port }),
  };
}

async function checkDirectory(dir: string, options: CheckOptions): Promise<ImportReport> {
  const stat = await fs.stat(dir).catch(() => undefined);
  if (!stat?.isDirectory()) {
    throw new ValidationError(t('commands.repo.importCheck.notADirectory', { path: dir }));
  }
  return {
    schemaVersion: 1,
    source: {
      kind: 'directory',
      name: path.resolve(dir),
      os: '',
      architecture: '',
      distribution: '',
      docker: { status: 'not-checked', version: '' },
    },
    ...(await checkTree(dir, options)),
  };
}

async function checkMachine(
  machine: string | undefined,
  options: CheckOptions
): Promise<ImportReport> {
  const facts = await collectFacts(machine);
  const kind = machine === undefined ? 'local' : 'machine';
  const name = machine ?? hostname();
  if (facts?.os !== 'Linux') {
    // No shell answered, or it is not Linux: say so and hand over the checklist. Nothing is inferred.
    return {
      schemaVersion: 1,
      source: {
        kind,
        name,
        os: facts?.os ?? '',
        architecture: facts?.architecture ?? '',
        distribution: '',
        docker: { status: 'not-checked', version: '' },
      },
      apps: [],
      listeners: [],
      notSeen: [unseen('notLinux')],
      checklist: facts?.os === 'Darwin' ? [] : windowsChecklist(),
    };
  }
  return {
    schemaVersion: 1,
    source: {
      kind,
      name,
      os: facts.os,
      architecture: facts.architecture,
      distribution: facts.distribution,
      docker: { status: facts.docker.status, version: facts.docker.version },
    },
    ...(await checkFacts(facts, options)),
    checklist: [],
  };
}

async function runImportCheck(cli: ImportCheckCliOptions): Promise<void> {
  if (cli.machine !== undefined && cli.path !== undefined) {
    throw new ValidationError(t('commands.repo.importCheck.oneSource'));
  }
  if (cli.machine !== undefined) await assertMachineExists(cli.machine);
  if (cli.to !== undefined) await assertMachineExists(cli.to);
  const options: CheckOptions = {
    source: await addressOf(cli.machine),
    ...(cli.to === undefined ? {} : { target: cli.to }),
    accept: checkAcceptance,
  };
  const report =
    cli.path === undefined
      ? await checkMachine(cli.machine, options)
      : await checkDirectory(cli.path, options);
  const format = getOutputFormat();
  if (format === 'table') renderReport(report);
  else outputService.print(report, format);
}

/** Register `repo import-check` under the `repo` command. */
export function registerRepoImportCheckCommand(repo: Command): void {
  repo
    .command('import-check')
    .summary(t('commands.repo.importCheck.descriptionShort'))
    .description(t('commands.repo.importCheck.description'))
    .option('-m, --machine <name>', t('commands.repo.importCheck.optionMachine'))
    .option('--path <dir>', t('commands.repo.importCheck.optionPath'))
    .option('--to <machine>', t('commands.repo.importCheck.optionTo'))
    .action(async (options: ImportCheckCliOptions) => {
      try {
        await runImportCheck(options);
      } catch (error) {
        handleError(error);
      }
    });
}
