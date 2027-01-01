/**
 * The files `backup download` from a machine keeps under `<dir>/<machine>`: one image and one state file per snapshot.
 *
 * Every run used to update `<name>.<tag>.img` in place, so the copy of last week was gone the moment this week's run
 * began, and gone for good when that run failed. Each run now writes a file of its own. Two copies are taken as the base
 * of a run, so only the differences travel: an interrupted copy of the same repository, which is of no use to anyone as
 * it is, and a complete one when `--update` says so, because the older copy no longer exists afterwards.
 */

import { existsSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import {
  acquireLocalLock,
  type ImageState,
  type LocalImagePaths,
  readImageState,
  releaseLocalLock,
} from './state.js';

/** What `--update` asks for: true is the newest complete copy, a path that one. */
export type UpdateChoice = true | string | undefined;

/** One copy on disk: its files, and its state as read. */
export interface MachineCopy {
  image: string;
  stateFile: string;
  state: ImageState;
}

/** `2026-12-01T03:00:00Z` as `20261201T030000Z`, the form a store download carries too. */
function compactTime(takenAt: string): string {
  return takenAt.replace(/\.\d+/, '').replace(/[^0-9TZ]/g, '');
}

/** The files of the snapshot taken at `takenAt`; the lock stays the repository's, so two runs of it never overlap. */
export function pathsAt(paths: LocalImagePaths, takenAt: string): LocalImagePaths {
  const stem = `${paths.stem}.${compactTime(takenAt)}`;
  return {
    ...paths,
    stem,
    image: join(paths.machineDir, `${stem}.img`),
    state: join(paths.machineDir, `${stem}.state.json`),
  };
}

function readCopy(paths: LocalImagePaths, file: string): MachineCopy | undefined {
  const stateFile = join(paths.machineDir, file);
  try {
    const state = readImageState(stateFile);
    return state
      ? { image: stateFile.replace(/\.state\.json$/, '.img'), stateFile, state }
      : undefined;
  } catch {
    // Not a state file of ours: nothing is known about the image beside it, so it is left alone.
    return undefined;
  }
}

/** Every copy of the repository `guid` in the directory, newest run first; one from before the names had a time too. */
function copiesOf(paths: LocalImagePaths, guid: string): MachineCopy[] {
  const mine = (file: string) =>
    file === `${paths.stem}.state.json` ||
    (file.startsWith(`${paths.stem}.`) &&
      /^\.\d{8}T\d{6}Z\.state\.json$/.test(file.slice(paths.stem.length)));
  return readdirSync(paths.machineDir)
    .filter(mine)
    .map((file) => readCopy(paths, file))
    .filter((copy): copy is MachineCopy => copy?.state.repo.guid === guid)
    .sort((a, b) => b.state.run.startedAt.localeCompare(a.state.run.startedAt));
}

function namedCopy(paths: LocalImagePaths, copies: MachineCopy[], file: string): MachineCopy {
  if (dirname(file) !== paths.machineDir) {
    throw new ValidationError(
      t('errors.backupImage.updateOtherDir', { file, dir: paths.machineDir })
    );
  }
  if (!existsSync(file)) throw new ValidationError(t('errors.backupImage.updateMissing', { file }));
  const copy = copies.find((c) => c.image === file);
  if (!copy) {
    throw new ValidationError(
      t('errors.backupImage.updateOtherRepo', { file, repo: basename(paths.stem) })
    );
  }
  return copy;
}

/** The copy a run starts from: an interrupted one first, else the one `--update` chooses, else none. */
export function chooseBase(
  paths: LocalImagePaths,
  guid: string,
  update: UpdateChoice
): MachineCopy | undefined {
  const copies = copiesOf(paths, guid);
  const named = typeof update === 'string' ? namedCopy(paths, copies, update) : undefined;
  const interrupted = copies.find((c) => c.state.status === 'incomplete');
  if (interrupted) return interrupted;
  if (named) return named;
  return update === true ? copies.find((c) => existsSync(c.image)) : undefined;
}

/**
 * Move the base's image to the run's name. Called once the run's own `incomplete` state is on disk, so a crash at any
 * point leaves either the old copy as it was or an image marked unusable, never a complete state beside changed bytes.
 * An upload holds the lock of the image it reads, so a copy being uploaded is not pulled away under it.
 */
export function takeBase(base: MachineCopy, target: LocalImagePaths): void {
  if (base.image === target.image) return;
  const lock = base.image.replace(/\.img$/, '.lock');
  const shared = lock === target.lock;
  if (!shared) acquireLocalLock(lock);
  try {
    if (existsSync(base.image)) renameSync(base.image, target.image);
    unlinkSync(base.stateFile);
  } finally {
    if (!shared) releaseLocalLock(lock);
  }
}
