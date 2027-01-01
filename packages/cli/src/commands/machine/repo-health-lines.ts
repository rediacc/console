import { t } from '../../i18n/index.js';
import type { RepoHealthLevel } from '../repo-health.js';
import type { RepoHealthEntry } from './health-folds.js';

const LEVEL_KEY: Record<Exclude<RepoHealthLevel, 'none'>, string> = {
  ok: 'commands.repo.health.fileLevelOk',
  warning: 'commands.repo.health.fileLevelWarning',
  error: 'commands.repo.health.fileLevelError',
};

/** A warning and an error stand among the issues with their reason. For any other level this is the one place that says it. */
const isAnIssue = (level: RepoHealthLevel): boolean => level === 'warning' || level === 'error';

/**
 * The lines about the health of each app. What renet says of an app that is no fault is said with it. The apps without a check of their own and without a word from renet share a line.
 */
export function repoHealthLines(
  repositories: readonly RepoHealthEntry[],
  labelOf: (r: RepoHealthEntry) => string
): string[] {
  const lines: string[] = [];
  const unchecked: string[] = [];
  for (const r of repositories) {
    const label = labelOf(r);
    const said = isAnIssue(r.level) ? undefined : r.error;
    if (r.level !== 'none') lines.push(`  ${label}: ${t(LEVEL_KEY[r.level])}`);
    else if (!said) unchecked.push(label);
    if (said) lines.push(`  ${label}: ${said}`);
  }
  if (unchecked.length > 0) {
    lines.push(
      t('commands.machine.health.repoHealthNoCheck', { repositories: unchecked.join(', ') })
    );
  }
  return lines;
}
