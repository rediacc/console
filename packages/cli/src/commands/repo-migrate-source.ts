/**
 * The old disk after a move. The machine that the app has left keeps it aside: until the start at the new home is confirmed without
 * an end, then for seven days, and with `--keep-source` until a person ends it. It gets an archived record of its own, which
 * holds the disk key too and says where the disk lies.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import type { KeptSource } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import { earliestEnd } from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import type { Moving } from '../services/repo/move.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { utcTime } from '../utils/utc-time.js';

/** Where the old disk is and until when; no end when nobody knows one yet. */
type SourceEnd = Pick<KeptSource, 'until' | 'earliestEnd'> & { datastore?: string };

const endOf = ({ until, earliestEnd: end }: SourceEnd): string | undefined =>
  until === null ? undefined : utcTime(earliestEnd({ until, earliestEnd: end ?? until }));

/** A served run does not write the archive; `repo deleted list` on a computer makes the record then. */
export async function recordSource({ guid, from }: Moving, kept: SourceEnd): Promise<void> {
  if (currentRequestContext() !== undefined) return;
  // Without an end it stays until a person ends it, so any time will do as the sign that it is kept.
  const asideUntil = endOf(kept) ?? new Date().toISOString();
  const { datastore } = kept;
  const aside = {
    asideUntil,
    asideOn: from,
    ...(datastore !== undefined && { asideIn: datastore }),
  };
  await configService.setArchivedAside([{ guid, machine: from, aside }]);
}

export async function saySourceKept({ name, from, to }: Moving, kept: KeptSource): Promise<void> {
  const until = endOf(kept);
  const about = { name, from, to, until: until ?? '' };
  const ref = await exactRef(name);
  // First and plainly: whoever wants to give the old machine back has to know that it is not free yet.
  outputService.warn(
    until === undefined
      ? t('commands.repo.migrate.sourceKeptEndless', about)
      : t('commands.repo.migrate.sourceKept', about)
  );
  if (currentRequestContext() !== undefined) {
    outputService.info(t('commands.repo.migrate.sourceRecordLater', { machine: from }));
  }
  outputService.info(
    (await configService.getRepository(name))?.credential
      ? t('commands.repo.migrate.sourceEncrypted', about)
      : t('commands.repo.migrate.sourceNotEncrypted', about)
  );
  if (!isAiAsking() && currentRequestContext() === undefined) {
    outputService.info(
      t('commands.repo.migrate.sourceEndNow', { ...about, command: nowCommand(ref, from) })
    );
  }
  const way = {
    ...about,
    first: deleteCommand(ref, to),
    then: `rdc repo undelete ${name}@${from}`,
    back: `rdc repo migrate ${name.split(':')[0]} --to ${from}`,
  };
  const record = await configService.getRepository(name);
  // Only an app is kept for a week when it is deleted, so a fork has no second way back.
  outputService.info(
    record && isKnownFork(record)
      ? t('commands.repo.migrate.wayBackFork', way)
      : t('commands.repo.migrate.wayBack', way)
  );
}
