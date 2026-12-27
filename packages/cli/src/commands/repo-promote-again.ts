/**
 * The same promote again after the machine could not be told that the config has it. The fork's entry has its new name by then, so
 * the name in the command is in no config any more, and only the ticket knows the promote. The swap is never sent a second time: only
 * what the ticket still owes is done, with the answer that the job has given in its log.
 */

import { t } from '../i18n/index.js';
import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { commandJobStore } from '../services/jobs/command-job.js';
import { waitForJob } from '../services/jobs/job-wait.js';
import { sshWaitDeps } from '../services/jobs/remote-deps.js';
import type { StepRunReport } from '../services/jobs/run-job.js';
import { stepNameOf } from '../services/jobs/steps-support.js';
import { isTerminalTicketState, type Ticket } from '../services/jobs/ticket-store.js';
import { type CliExitError, notFound } from '../utils/cli-exit-error.js';
import { SETTLE } from './repo-promote-start.js';

export interface UnfinishedPromote {
  ticket: Ticket;
  /** The name that the fork had, and the one that its GUID has now. */
  fork: string;
  now: string;
  /** The app that was promoted into. */
  grand: string;
  /** The app was promoted into once more since. The machine is still told, but what ran before this one is no reason to start it. */
  isOutdated: boolean;
}

type Repos = Awaited<ReturnType<typeof configService.listRepositories>>;

interface PromoteTicket extends UnfinishedPromote {
  guid: string;
  grandGuid: string;
}

/** Every promote that the tickets know of a repository that is still in the config, whatever name it had, the newest first. */
function allPromotes(repos: Repos): PromoteTicket[] {
  return commandJobStore()
    .all()
    .flatMap((ticket) => {
      const params = ticket.steps.find((step) => stepNameOf(step.name) === SETTLE)?.params;
      const now = repos.find(({ config }) => config.repositoryGuid === params?.forkGuid)?.name;
      if (!params?.operation || now === undefined) return [];
      const [fork, grand, guid, grandGuid] = (
        ['fork', 'grand', 'forkGuid', 'grandGuid'] as const
      ).map((key) => String(params[key]));
      return [{ ticket, fork, now, grand, guid, grandGuid, isOutdated: false }];
    });
}

const isFinished = ({ ticket }: PromoteTicket): boolean =>
  ticket.stepsDone.some((step) => stepNameOf(step) === SETTLE);

/** A job that ended without a swap owes nothing. One whose end is not known yet is asked. */
const canHaveSwapped = ({ ticket }: PromoteTicket): boolean =>
  ticket.state === 'succeeded' || !isTerminalTicketState(ticket.state);

/**
 * The newest promote of this fork that is not finished. Undefined while a repository has the name, or when no ticket knows one.
 *
 * Names of forks are used again, so the GUID says which fork it is. What was promoted of a GUID up to its last finished promote is over:
 * it holds the replaced data since then, and its name is no answer to somebody who looks for the fork.
 */
export async function unfinishedPromote(ref: string): Promise<UnfinishedPromote | undefined> {
  const { name, tag } = parseRef(ref);
  if (!tag) return undefined;
  const fork = `${name}:${tag}`;
  const repos = await configService.listRepositories();
  if (repos.some((repo) => repo.name === fork)) return undefined;
  const all = allPromotes(repos);
  const left = all.filter(
    (one, at) =>
      one.fork === fork && !all.slice(0, at + 1).some((p) => p.guid === one.guid && isFinished(p))
  );
  if (left.length === 0) return undefined;
  const open = left.find(canHaveSwapped);
  if (!open) throw renamed(left[0]);
  const since = all.slice(0, all.indexOf(open));
  return {
    ...open,
    isOutdated: since.some((p) => p.grandGuid === open.grandGuid && canHaveSwapped(p)),
  };
}

/** Nothing was swapped, and the name was changed since. */
const renamed = ({ fork, now }: Pick<UnfinishedPromote, 'fork' | 'now'>): CliExitError =>
  notFound(t('commands.repo.promote.renamed', { name: fork, now }));

/** Do what it still owes. It ends with every step done, or it throws or gives what is left. */
export async function finishPromote(unfinished: UnfinishedPromote): Promise<StepRunReport> {
  const { ticket, fork, isOutdated } = unfinished;
  const outcome = await waitForJob(commandJobStore(), ticket, sshWaitDeps(), {
    // A passer-by starts nothing that was tried before: it names the command.
    own: !isOutdated,
    onEvent: () => undefined,
  });
  if (outcome.kind === 'never-started') throw renamed(unfinished);
  if (outcome.kind !== 'finished') {
    const job = ticket.jobId ?? ticket.requestId;
    throw new Error(t('commands.repo.promote.endUnseen', { fork, command: `rdc job wait ${job}` }));
  }
  if (outcome.status.state !== 'succeeded') throw renamed(unfinished);
  return outcome.steps;
}
