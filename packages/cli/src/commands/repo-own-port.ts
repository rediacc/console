/**
 * `repo own-port <name> --port <n>`: an app that was started while another one had its port is served at another number. This gives
 * it its own one, once that is free. A number that a deleted app keeps goes only after a person has read whose it is, since that
 * app then comes back at another port. An AI does not take it.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { machineWords } from '../services/repo/machine-words.js';
import {
  askForOwnPort,
  holderEnd,
  holderName,
  type OwnPortAnswer,
  type OwnPortOutcome,
  ownPortSentence,
  type PortWish,
} from '../services/repo/own-port.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { personOnly } from '../utils/person-only.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { assertMachineExists } from './_validate.js';

interface OwnPortOptions {
  port: string;
  udp?: boolean;
  debug?: boolean;
}

function parsePort(text: string): number {
  const port = /^\d{1,5}$/.test(text) ? Number(text) : 0;
  if (port < 1 || port > 65_535) {
    throw new ValidationError(t('commands.repo.ownPort.badPort', { port: text }));
  }
  return port;
}

/** Ask, and once more when the number is kept for a deleted app and a person gives it away. Undefined: the person said no. */
async function ask(wish: PortWish): Promise<OwnPortOutcome | undefined> {
  const outcome = await askForOwnPort(wish);
  if (outcome.is !== 'refused' || outcome.refusal.code !== 'reserved' || isAiAsking()) {
    return outcome;
  }
  const { hadBy } = outcome.refusal;
  const { askInPerson } = await import('../utils/prompt.js');
  const question = t('commands.repo.ownPort.takeReserved', {
    name: wish.repository,
    port: wish.port,
    other: holderName(hadBy),
    until: holderEnd(hadBy),
  });
  if (await askInPerson(question)) return await askForOwnPort(wish, true);
  outputService.info(t('status.cancelled'));
  return undefined;
}

function renderFailure(wish: PortWish, outcome: Exclude<OwnPortOutcome, { is: 'given' }>): void {
  const { repository: name, machine } = wish;
  if (outcome.is === 'unknown there') {
    throw stateMismatch(t('commands.repo.ownPort.olderEngine', { machine }), {
      next: {
        summary: t('commands.repo.ownPort.olderEngineNext'),
        options: [
          {
            description: t('commands.repo.delete.weekUnknownSetup'),
            run: `rdc machine setup ${machine}`,
          },
        ],
      },
    });
  }
  if (outcome.is === 'failed') {
    const failed = t('commands.repo.ownPort.failed', { name, machine });
    // The words of a machine can name a command that is not for an AI.
    const error = outcome.result.error && machineWords(outcome.result.error);
    renderLocalExecutionFailure({ ...outcome.result, error }, failed);
    return;
  }
  const { message, ...facts } = outcome.refusal;
  const said = ownPortSentence(outcome.refusal, wish) ?? machineWords(message);
  if (outcome.refusal.code === 'reserved' && isAiAsking()) {
    throw personOnly(said, { code: 'reserved', exitCode: 1, data: facts });
  }
  renderLocalExecutionFailure(
    { exitCode: 1, error: said, errorCode: outcome.refusal.code, data: facts },
    said
  );
}

function sayGiven({ repository: name, machine }: PortWish, answer: OwnPortAnswer): void {
  const { port, before, service, hadBy } = answer;
  outputService.success(t('commands.repo.ownPort.completed', { name, service, port, machine }));
  if (before !== port) {
    outputService.warn(t('commands.repo.ownPort.before', { before, port }));
  }
  if (hadBy) {
    outputService.info(t('commands.repo.ownPort.hadBy', { other: holderName(hadBy), port }));
  }
}

async function handleOwnPort(ref: string, options: OwnPortOptions): Promise<void> {
  const port = parsePort(options.port);
  const { repoKey, machineName: machine, kubeCluster } = await resolveRepoRef(ref);
  if (kubeCluster) {
    throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb: 'own-port' }));
  }
  await assertMachineExists(machine);
  const wish: PortWish = {
    repository: repoKey,
    machine,
    datastore: await recordedDatastoreMount(repoKey),
    port,
    protocol: options.udp ? 'udp' : 'tcp',
    debug: options.debug,
  };
  const outcome = await ask(wish);
  if (!outcome) return;
  if (outcome.is !== 'given') {
    renderFailure(wish, outcome);
    return;
  }
  sayGiven(wish, outcome.answer);
  if (getOutputFormat() === 'table') return;
  outputService.print({ repository: repoKey, machine, ...outcome.answer }, getOutputFormat());
}

export function registerRepoOwnPortCommand(repo: Command): void {
  repo
    .command('own-port')
    .summary(t('commands.repo.ownPort.descriptionShort'))
    .description(t('commands.repo.ownPort.description'))
    .argument('<ref>', t('options.repoRef'))
    .requiredOption('--port <port>', t('commands.repo.ownPort.portOption'))
    .option('--udp', t('commands.repo.ownPort.udpOption'))
    .option('--debug', t('options.debug'))
    .action(async (ref: string, options: OwnPortOptions) => {
      try {
        await handleOwnPort(ref, options);
      } catch (error) {
        handleError(error);
      }
    });
}
