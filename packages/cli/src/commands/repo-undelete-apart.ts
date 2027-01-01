/** What is apart once a deleted app is back: forks that stay elsewhere, an app without its forks, a newer copy on another machine. */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext, yesGiven } from '../services/core/request-context.js';
import { entryOf, listDeleted, sameGuid } from '../services/repo/deleted-week.js';
import { deleteCommand, keyRef } from '../services/repo/exact-ref.js';
import {
  type Apart,
  findApart,
  type Left,
  type NewerCopy,
  newerCopyOn,
} from '../services/repo/family-apart.js';
import { configMachines } from '../services/repo/kept-disks.js';
import type { Returning } from '../services/repo/undelete.js';
import type { NextAction } from '../types/errors.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { utcTime } from '../utils/utc-time.js';
/** Where its machine says that it was moved to; undefined when no move has put it aside, or when nobody can say. */
export async function movedTo({
  guid,
  machine,
  datastore,
}: Returning): Promise<string | undefined> {
  const list = await listDeleted(machine, { repository: guid, datastore }).catch(() => undefined);
  return (list && entryOf(list, guid)?.movedTo) ?? undefined;
}

async function whatIsLeft(returning: Returning): Promise<Left> {
  const { guid } = returning;
  const to = await movedTo(returning);
  const isKnown = !!to && (await configMachines()).includes(to);
  const newer = isKnown ? await newerCopyOn(to, guid) : undefined;
  return { apart: await findApart(returning), ...(newer && { newer }) };
}

type Step = NonNullable<NextAction['options']>[number];

const takeNewer = (guid: string, { machine }: NewerCopy): Step => ({
  description: t('commands.repo.undelete.newerTake', { there: machine }),
  run: `rdc repo undelete ${guid}@${machine}`,
});

/** The commands that settle one that is elsewhere: it is deleted there, and its old copy comes back where one is kept. */
function stepsFor({ name, guid, machine, isCopy, isKeptHere }: Apart, back: string): Step[] {
  const remove = {
    description: isCopy
      ? t('commands.repo.undelete.apartDelete', { name, there: machine })
      : t('commands.repo.undelete.wayBackDelete', { there: machine }),
    run: deleteCommand(keyRef(name), machine),
  };
  const undelete = {
    description: t('commands.repo.undelete.wayBackUndelete', { machine: back }),
    run: `rdc repo undelete ${guid}@${back}`,
  };
  return isKeptHere ? [remove, undelete] : [remove];
}

export function sayNewer({ guid, name }: Returning, newer: NewerCopy): void {
  const { machine: there } = newer;
  if (newer.is === 'unknown') {
    outputService.warn(t('commands.repo.undelete.newerUnknown', { name, there }));
    return;
  }
  const { run: command } = takeNewer(guid, newer);
  const { until } = newer;
  outputService.warn(
    until === null
      ? t('commands.repo.undelete.newerNoEnd', { name, there, command })
      : t('commands.repo.undelete.newerUntil', { name, there, command, when: utcTime(until) })
  );
}

const isAlone = ({ guid }: Returning, [first]: readonly Apart[]): boolean =>
  first !== undefined && sameGuid(first.guid, guid);

/** One sentence for each that will be apart: a fork that stays, or the one that comes back without its app. */
function sayWhoIsApart(returning: Returning, apart: readonly Apart[]): void {
  const { name, machine } = returning;
  for (const one of apart) {
    const about = { name: one.name, there: one.machine, app: name.split(':')[0], machine };
    if (isAlone(returning, apart)) {
      outputService.warn(t('commands.repo.undelete.apartItself', about));
    } else {
      outputService.warn(
        one.isSure
          ? t('commands.repo.undelete.apartStays', about)
          : t('commands.repo.undelete.apartUnknown', about)
      );
    }
  }
}

/** Look at the others and say it, once, before a question. */
export async function tellLeft(returning: Returning): Promise<Left> {
  if (returning.told?.left) return returning.told.left;
  const left = await whatIsLeft(returning);
  if (returning.told) returning.told.left = left;
  if (left.newer) sayNewer(returning, left.newer);
  sayWhoIsApart(returning, left.apart);
  return left;
}

/** The same, and a refusal where nobody can answer the question that comes next. `--yes` goes on with what was typed, nothing else. */
export async function tellBeforeAsking(returning: Returning): Promise<Left> {
  const left = await tellLeft(returning);
  const { apart, newer } = left;
  const canAnswer = currentRequestContext() !== undefined || process.stdin.isTTY === true;
  if (yesGiven() || canAnswer || (apart.length === 0 && newer?.is !== 'kept')) return left;
  const { guid, name, machine } = returning;
  throw stateMismatch(t('commands.repo.undelete.apartNeedsWord', { name, machine }), {
    next: {
      summary: t('commands.repo.undelete.apartNeedsWordNext'),
      options: [
        ...(newer?.is === 'kept' ? [takeNewer(guid, newer)] : []),
        {
          description: t('commands.repo.undelete.apartAnyway', { machine }),
          run: `rdc repo undelete ${guid}@${machine} --yes`,
        },
      ],
    },
  });
}

/** One that no move has put aside gets no question of its own, so the others of its family are a reason for one. */
export async function mayLeaveOthers(returning: Returning): Promise<boolean> {
  // One that was moved gets the question about its older copy, and that comes later.
  if (returning.told?.left || (await movedTo(returning)) !== undefined) return true;
  const { apart } = await tellBeforeAsking(returning);
  if (apart.length === 0) return true;
  const { name, machine } = returning;
  const { askConfirm } = await import('../utils/prompt.js');
  return await askConfirm(t('commands.repo.undelete.apartConfirm', { name, machine }));
}

/** That it is back, and in the same breath who is not with it. */
function whatIsTrue(returning: Returning, apart: readonly Apart[]): string {
  const { name, machine } = returning;
  const back = t('commands.repo.undelete.partLeftBack', { name, machine });
  if (isAlone(returning, apart)) {
    return `${back} ${t('commands.repo.undelete.partLeftApp', { app: name.split(':')[0] })}`;
  }
  const others = apart.map((one) =>
    one.isSure
      ? t('commands.repo.undelete.partLeftStill', { name: one.name, there: one.machine })
      : t('commands.repo.undelete.partLeftUnknown', { name: one.name, there: one.machine })
  );
  return [back, ...others].join(' ');
}

/** After it: who is elsewhere, and the commands for each. The exit code says that something is left. */
export function sayApart(returning: Returning, apart: readonly Apart[]): object[] {
  if (apart.length === 0) return [];
  outputService.partLeft(whatIsTrue(returning, apart), {
    summary: t('commands.repo.undelete.partLeftNext'),
    options: apart.flatMap((one) => stepsFor(one, returning.machine)),
  });
  outputService.warn(t('commands.repo.undelete.apartUntilThen'));
  return apart.map((one) => {
    const steps = stepsFor(one, returning.machine);
    for (const { description, run } of steps) outputService.info(`${description}: ${run}`);
    const { name, guid, machine, isSure } = one;
    return { name, guid, machine, isSure, commands: steps.map(({ run }) => run) };
  });
}
