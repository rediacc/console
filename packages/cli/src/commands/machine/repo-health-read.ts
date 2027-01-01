/** The answer of `repository health` of every app of a machine, as this caller may hear it. */

import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { configService } from '../../services/config/config-resources.js';
import { getExecutor } from '../../services/executor/executor-factory.js';
import { sayCutStop } from '../../services/repo/open-moves.js';
import { omitKey } from '../../utils/omit-key.js';
import { containersNotesNamed } from './containers-notes.js';
import {
  foldRepoHealthResult,
  foldWithinLimits,
  nameRepoHealth,
  type RepoHealthFold,
} from './health-folds.js';
import { withMovesOf } from './waiting-copies.js';

/** Run `repository_health --all --strict` on the machine and fold its answer. */
export async function fetchRepoHealth(machineName: string): Promise<RepoHealthFold> {
  try {
    const localConfig = await configService.getLocalConfig();
    const machine = localConfig.machines[machineName] as { datastore?: string } | undefined;
    const result = await getExecutor().execute({
      functionName: 'repository_health',
      machineName,
      datastore: machine?.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
      params: { all: true, strict: true },
      captureOutput: true,
      // The verdict reads this answer now: `--background` must not hand back a ticket in its place.
      probe: true,
    });
    return foldRepoHealthResult(result);
  } catch (error) {
    return {
      status: 'failed',
      repositories: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * The apps that a cut move has left down on `machine`, in the words of `repo status`. The machine names its start in any case, and a
 * config that has the family at the new place already cannot start it by that. An app that this config does not have keeps the words of
 * the machine.
 */
export async function withCutMoves(fold: RepoHealthFold, machine: string): Promise<RepoHealthFold> {
  if (fold.status !== 'ok') return fold;
  const repositories = await Promise.all(
    fold.repositories.map(async (r) => {
      if (!r.cut_move) return r;
      const { name, text } = await sayCutStop(r.cut_move, machine);
      const rest = omitKey(r, 'cut_move');
      return name === undefined ? rest : { ...rest, error: text };
    })
  );
  return { ...fold, repositories };
}

/** The copies of moves that wait on `machine`, with the names and the commands of this config. */
export async function withNamedCopies(
  fold: RepoHealthFold,
  machine: string
): Promise<RepoHealthFold> {
  if (fold.status !== 'ok' || !fold.leftDisks) return fold;
  return { ...fold, leftDisks: await withMovesOf(fold.leftDisks, machine) };
}

type NameOf = Parameters<typeof nameRepoHealth>[1];

/** The answer about the apps with their names. `inConfig` knows those of this config alone, for a command. */
function namedFold(read: RepoHealthFold, nameOf: NameOf, inConfig: NameOf): RepoHealthFold {
  const fold = nameRepoHealth(read, nameOf);
  return fold.status === 'ok'
    ? { ...fold, ...containersNotesNamed(fold.containersNotes, inConfig, nameOf) }
    : fold;
}

/** What this caller may hear of it, with names, and with the commands that this config can tell. */
export async function readRepoHealth(
  name: string,
  nameOf: NameOf,
  inConfig: NameOf
): Promise<RepoHealthFold> {
  const read = foldWithinLimits(await fetchRepoHealth(name));
  const fold = await withCutMoves(namedFold(read, nameOf, inConfig), name);
  return await withNamedCopies(fold, name);
}
