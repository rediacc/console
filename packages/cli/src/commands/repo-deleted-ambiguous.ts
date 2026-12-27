/** The refusal of a name that means more than one deleted repository, with one command for each of them. */

import { t } from '../i18n/index.js';
import type { ArchivedRepository } from '../types/index.js';
import { ambiguous, type CliExitError } from '../utils/cli-exit-error.js';

interface Kept {
  record: ArchivedRepository;
  machine: string;
}

export function severalDeleted(
  ref: string,
  verb: 'undelete' | 'delete',
  found: readonly Kept[]
): CliExitError {
  const rows = found.map(({ record, machine }) => ({
    place: `${record.repositoryGuid}@${machine}`,
    name: record.tag === 'latest' ? record.name : `${record.name}:${record.tag}`,
    machine,
    deletedAt: record.deletedAt,
  }));
  const list = rows
    .map(({ place, name, deletedAt }) => `  ${place}  ${name}  ${deletedAt}`)
    .join('\n');
  return ambiguous(t('commands.repo.deleted.ambiguous', { ref, list }), {
    next: {
      summary: t('commands.repo.deleted.ambiguousNext'),
      options: rows.map(({ place, name, machine, deletedAt }) => ({
        description: t('commands.repo.deleted.ambiguousOne', { name, machine, deletedAt }),
        run: `rdc repo ${verb} ${place}`,
      })),
    },
  });
}
