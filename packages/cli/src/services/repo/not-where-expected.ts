/**
 * Why a repository is not on the machine where the config has it.
 *
 * Asked once a command was refused for that, so it costs nothing while all is well. After a move that broke off, the general advice,
 * `config reconcile`, does not help: the disk is whole on one of two machines, and one command goes on. The machine that the app has
 * left keeps a note of the move, and that note decides.
 */

import { t } from '../../i18n/index.js';
import type { NextAction } from '../../types/errors.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { utcTime } from '../../utils/utc-time.js';
import { configService } from '../config/config-resources.js';
import type { CutStop, DeletedEntry, MoveState } from './deleted-contract.js';
import { earliestEnd, entryOf, listDeleted, sameGuid } from './deleted-week.js';
import { deleteCommand, keyRef } from './exact-ref.js';
import { findMoveTo } from './unfinished-move.js';

export interface Missing {
  guid: string;
  /** Where the config has it. */
  machine: string;
  /** The mount it lies in there; undefined for the default one. */
  datastore?: string;
}

/** A move that is not complete, as the note on the machine `from` has it. */
export interface OpenMove {
  from: string;
  move: MoveState;
  /** The apps that it has left down on `from`. */
  stopped?: readonly CutStop[];
}

/**
 * The app is on the machine that it had left, and this copy of it is on the other one: somebody has brought the app back alone. No
 * move broke off, and the command that goes on would take the app away again.
 */
export function isSplit({ family }: MoveState, guid: string): boolean {
  const own = family.find((one) => sameGuid(one.guid, guid));
  const app = family.at(0);
  return own?.place === 'there' && app?.place === 'here' && !sameGuid(app.guid, guid);
}

const goOn = (name: string, to: string): NonNullable<NextAction['options']>[number] => ({
  description: t('commands.repo.migrate.next.again'),
  run: `rdc repo migrate ${name.split(':')[0]} --to ${to}`,
});

/** The fact with the `name` that this config has. The machine has written the one that it knew, and that can be another one. */
export const cutFact = ({ fact, name: theirs }: CutStop, name: string): string =>
  theirs !== '' && fact.startsWith(`${theirs} `) ? `${name}${fact.slice(theirs.length)}` : fact;

/** The sentence and the commands for a repository `name` whose move is not complete. */
export function openMoveError(
  { name, guid }: { name: string; guid: string },
  { from, move, stopped }: OpenMove
): CliExitError {
  const { to } = move;
  const about = { name, from, to, app: name.split(':')[0] };
  if (move.step === 'written') {
    return stateMismatch(t('commands.repo.migrate.written', about), {
      next: {
        summary: t('commands.repo.migrate.next.wayBack'),
        options: [
          {
            description: t('commands.repo.migrate.next.undelete', { from }),
            run: `rdc repo undelete ${guid}@${from}`,
          },
        ],
      },
    });
  }
  if (isSplit(move, guid)) {
    return stateMismatch(t('services.move.split', about), {
      next: {
        summary: t('services.move.splitNext'),
        options: [
          {
            description: t('services.move.splitTogether', about),
            run: goOn(name, to).run,
          },
          {
            description: t('commands.repo.undelete.wayBackDelete', { there: to }),
            run: deleteCommand(keyRef(name), to),
          },
        ],
      },
    });
  }
  const cut = stopped?.find((one) => sameGuid(one.guid, guid));
  const whole = t('services.move.notComplete', about);
  return stateMismatch(cut ? `${whole} ${cutFact(cut, name)}.` : whole, {
    next: { summary: t('commands.repo.migrate.next.goesOn'), options: [goOn(name, to)] },
  });
}

function deletedHere(name: string, { guid, machine }: Missing, entry: DeletedEntry): CliExitError {
  const { until } = entry;
  const when = until
    ? utcTime(earliestEnd({ until, earliestEnd: entry.earliestEnd ?? until }))
    : t('commands.repo.admin.archive.purge.noEnd');
  return stateMismatch(t('services.move.deletedHere', { name, machine, when }), {
    next: {
      summary: t('services.move.deletedHereNext'),
      options: [
        {
          description: t('commands.repo.migrate.next.undelete', { from: machine }),
          run: `rdc repo undelete ${guid}@${machine}`,
        },
      ],
    },
  });
}

/** The better refusal, or undefined when no machine knows of a move or a delete. Never throws: the first refusal stands then. */
export async function notWhereExpected(missing: Missing): Promise<CliExitError | undefined> {
  try {
    return await ask(missing);
  } catch {
    return undefined;
  }
}

async function ask(missing: Missing): Promise<CliExitError | undefined> {
  const { guid, machine, datastore } = missing;
  const all = await configService.listRepositories();
  const own = all.find(({ config }) => sameGuid(config.repositoryGuid, guid));
  if (!own) return undefined;
  const { name } = own;
  const list = await listDeleted(machine, {
    repository: guid,
    datastore,
    asIs: true,
    olderHasNone: true,
  });
  const entry = list.lives === true ? undefined : entryOf(list, guid);
  if (entry?.move) return openMoveError({ name, guid }, { from: machine, move: entry.move });
  // A move by an older renet left no note, so nobody can say how far it is.
  if (entry) return entry.movedTo === null ? deletedHere(name, missing, entry) : undefined;
  const family = name.split(':')[0];
  const guids = all.filter((one) => one.name.split(':')[0] === family);
  const { open } = await findMoveTo(
    guids.map(({ config }) => config.repositoryGuid),
    machine
  );
  return open && openMoveError({ name, guid }, open);
}
