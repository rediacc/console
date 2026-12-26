/**
 * The files `backup download --store` keeps on the target directory: one image per snapshot.
 *
 * Every download used to be written to `<name>.<tag>.img`, and renet takes an existing destination as its base and
 * turns it into the snapshot asked for. Fetching three old snapshots into one folder therefore left only the last. The
 * name now carries the snapshot, so two snapshots never meet, and the partial file `<image>.partial` belongs to one
 * snapshot too: the same command resumes it, and another snapshot never touches it.
 *
 * Turning an older image into a newer snapshot saves transfer and space. It destroys the older one, so it happens only
 * to the file named with `--update`.
 */

import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  statSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';

/** The staging file renet assembles an image in (fetchImagePartialSuffix in private/renet/cmd/renet/backup_fetch_image.go). */
const PARTIAL_SUFFIX = '.partial';

/** "LUKS" followed by 0xBA 0xBE: the first six bytes of every LUKS1 and LUKS2 volume. */
export const LUKS_MAGIC = Buffer.from([0x4c, 0x55, 0x4b, 0x53, 0xba, 0xbe]);

const SNAPSHOT_ID = /^(\d{8}T\d{6}Z)-([0-9a-f]{8})[0-9a-f]{8}$/;
const SNAPSHOT_IN_NAME = /\.(\d{8}T\d{6}Z-[0-9a-f]{8})\.img$/;

/** `<name>.<tag>.<UTC time>-<first 8 of the id>.img`: which repository, and which of its snapshots. */
export function storeImageName(name: string, tag: string, snapshotId: string): string {
  const match = SNAPSHOT_ID.exec(snapshotId);
  // An id of another shape is used whole: a longer name is harmless, two snapshots under one name are not.
  const snapshot = match ? `${match[1]}-${match[2]}` : snapshotId.replace(/[^A-Za-z0-9._-]/g, '_');
  return `${name}.${tag}.${snapshot}.img`;
}

/** The snapshot an image file names, or undefined for a file from before the snapshot was part of the name. */
export function snapshotOfImage(file: string): string | undefined {
  return SNAPSHOT_IN_NAME.exec(basename(file))?.[1];
}

/**
 * Refuse a file at the image's name that is no repository image: renet would rewrite it cell by cell. A repository image
 * there is this snapshot's own, so fetching again checks it and repairs what differs.
 */
export function assertImageOrAbsent(dest: string): void {
  if (!existsSync(dest)) return;
  const head = Buffer.alloc(LUKS_MAGIC.length);
  if (isRegularFile(dest)) {
    const fd = openSync(dest, 'r');
    try {
      readSync(fd, head, 0, head.length, 0);
    } finally {
      closeSync(fd);
    }
  }
  if (!head.equals(LUKS_MAGIC)) {
    throw new ValidationError(t('errors.backupImage.storeNoLuksHeader', { image: dest }));
  }
}

/** The newest earlier download of `name:tag` in `dir`, for `--update` without a file; the time in the name orders them. */
export function newestStoreImage(dir: string, name: string, tag: string): string | undefined {
  const mine = readdirSync(dir)
    .filter((file) => file.startsWith(`${name}.${tag}.`) && snapshotOfImage(file) !== undefined)
    .sort((a, b) => a.localeCompare(b));
  const newest = mine.at(-1) ?? `${name}.${tag}.img`;
  return isRegularFile(join(dir, newest)) ? join(dir, newest) : undefined;
}

function isRegularFile(path: string): boolean {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Refuse a `--update` file that is not an earlier store download of this repository in this directory. A missing file is
 * no error here: an interrupted update has already moved it, and the same command then resumes.
 */
export function assertUpdatable(update: string, dir: string, name: string, tag: string): void {
  if (dirname(update) !== dir) {
    throw new ValidationError(t('errors.backupImage.updateOtherDir', { file: update, dir }));
  }
  const file = basename(update);
  const legacy = file === `${name}.${tag}.img`;
  if (!legacy && !(file.startsWith(`${name}.${tag}.`) && snapshotOfImage(file) !== undefined)) {
    throw new ValidationError(
      t('errors.backupImage.updateOtherRepo', { file: update, repo: `${name}:${tag}` })
    );
  }
  // A machine download is described by its state file (sha256 included), which an update would make untrue.
  if (existsSync(join(dir, `${file.slice(0, -'.img'.length)}.state.json`))) {
    throw new ValidationError(t('errors.backupImage.updateMachineCopy', { file: update }));
  }
  if (existsSync(update) && !isRegularFile(update)) {
    throw new ValidationError(t('errors.backupImage.updateMissing', { file: update }));
  }
}

/**
 * The base of an update as it moves through the attempts of one run: named by the person, moved to the partial file of
 * the snapshot being fetched, and put back when renet never changed it.
 */
export class UpdateBase {
  private at: string;
  private stamp: { mtimeMs: number; size: number } | undefined;

  constructor(readonly original: string) {
    this.at = original;
  }

  /** Move the base to where renet resumes `dest` from. A partial file already there is newer work and wins. */
  adopt(dest: string): void {
    const partial = dest + PARTIAL_SUFFIX;
    // Both are images of the snapshot asked for, nearer to it than any older one: the base stays as it is.
    if (this.at === partial || existsSync(partial)) return;
    if (this.at !== dest && existsSync(dest)) return;
    if (!isRegularFile(this.at)) {
      throw new ValidationError(t('errors.backupImage.updateMissing', { file: this.original }));
    }
    const { mtimeMs, size } = statSync(this.at);
    renameSync(this.at, partial);
    this.stamp ??= { mtimeMs, size };
    this.at = partial;
  }

  /** True once the older image was taken as the base, so it no longer exists under its own name. */
  get used(): boolean {
    return this.at !== this.original;
  }

  /** After a failed run: give the file its name back when not one byte of it was changed. Answers whether it did. */
  restoreUntouched(): boolean {
    if (this.at === this.original || !this.stamp || !isRegularFile(this.at)) return false;
    const { mtimeMs, size } = statSync(this.at);
    if (mtimeMs !== this.stamp.mtimeMs || size !== this.stamp.size) return false;
    if (existsSync(this.original)) return false;
    renameSync(this.at, this.original);
    this.at = this.original;
    return true;
  }
}
