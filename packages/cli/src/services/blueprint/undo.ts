/**
 * Takes back what an install has made.
 *
 * It knows only the repositories this run has made, each by its GUID, so a repository that was there before is out of its reach. The repository holds the files, the passwords and the secrets, and the engine drops the route hold together with it.
 */

import { deleteCommand, keyRef } from '../repo/exact-ref.js';
import { say } from './install-texts.js';
import type { InstallMachine, Leftover, RepoTarget } from './install-types.js';

/** What this run has made so far. */
export interface Made {
  repo?: RepoTarget;
  copy?: RepoTarget;
}

type UndoStep = (made: Made, machine: InstallMachine) => Promise<Leftover[]>;

async function removeOne(machine: InstallMachine, target: RepoTarget | undefined) {
  if (!target) return [];
  try {
    await machine.remove(target);
    return [];
  } catch {
    return [
      {
        repository: target.repo,
        command: deleteCommand(keyRef(target.repo), undefined, '--archive-config'),
      },
    ];
  }
}

const REMOVE_REPOSITORY = 'remove-repository';

/** The names a package may put into its undo list. */
const UNDO_STEPS: Readonly<Record<string, UndoStep>> = {
  // The copy first: it was made from the repository.
  [REMOVE_REPOSITORY]: async ({ copy, repo }, machine) => [
    ...(await removeOne(machine, copy)),
    ...(await removeOne(machine, repo)),
  ],
};

/** Names of an undo list that nobody can carry out. An install with one is refused before it starts. */
export const unknownUndoSteps = (names: readonly string[]): string[] =>
  names.filter((name) => !Object.hasOwn(UNDO_STEPS, name));

/** Runs the undo list; the repository goes in any case. A step that fails keeps none of the others from running. */
export async function undoInstall(
  names: readonly string[],
  made: Made,
  machine: InstallMachine
): Promise<Leftover[]> {
  const steps = names.includes(REMOVE_REPOSITORY) ? names : [...names, REMOVE_REPOSITORY];
  const left: Leftover[] = [];
  for (const name of steps) left.push(...(await UNDO_STEPS[name](made, machine)));
  return left;
}

/** The sentences about an undo: that all is gone, or what is left and how it goes. */
export const undoSentences = (left: readonly Leftover[]): string[] =>
  left.length === 0
    ? [say('undo.clean')]
    : left.map(({ repository, command }) => say('undo.left', { repo: repository, command }));
