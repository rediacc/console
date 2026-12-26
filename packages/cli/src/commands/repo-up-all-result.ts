/** What `repo up --all` did with each repository, for a person. The engine ends with 0 also when some did not start. */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';

interface UpAllResult {
  name: string;
  status: string;
  error?: string;
}

/** What a dry run would do. */
const WOULD_START = new Set(['would_start', 'would_restart_services']);

/** The batch also comes across files that are no repository, such as its lock files. */
const REPOSITORY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function resultsIn(stdout: string | undefined): UpAllResult[] | undefined {
  try {
    const { results } = parseCapturedJson<{ results?: UpAllResult[] }>(stdout ?? '');
    return results?.filter(({ name }) => REPOSITORY.test(name));
  } catch {
    return undefined;
  }
}

/** Why the engine has left one alone. A reason that a newer engine gives is said in the engine's own words. */
function leftAlone(status: string): string {
  switch (status) {
    case 'already_running':
      return t('commands.repo.upAll.leftAlone.alreadyMounted');
    case 'skipped_busy':
      return t('commands.repo.upAll.leftAlone.busy');
    default:
      return status.replace(/^skipped_/, '').replaceAll(/[_-]/g, ' ');
  }
}

type Outcome = 'started' | 'planned' | 'skipped' | 'failed';

function outcomeOf({ status, error }: UpAllResult): Outcome {
  if (status === 'failed' || error) return 'failed';
  if (status === 'started') return 'started';
  return WOULD_START.has(status) ? 'planned' : 'skipped';
}

function sayOne(outcome: Outcome, name: string, { status, error }: UpAllResult): void {
  if (outcome === 'planned') outputService.info(t('commands.repo.upAll.wouldStart', { name }));
  if (outcome === 'skipped') {
    outputService.info(t('commands.repo.upAll.skipped', { name, reason: leftAlone(status) }));
  }
  if (outcome === 'failed') {
    outputService.warn(t('commands.repo.upAll.notStarted', { name, reason: error ?? status }));
  }
}

/** Says what became of the batch, and fails the command when a repository did not start. False when the engine did not say. */
export async function reportUpAll(stdout: string | undefined): Promise<boolean> {
  const results = resultsIn(stdout);
  if (!results) return false;
  const nameOf = createGuidResolver(await loadGuidMap());
  const count = { started: 0, planned: 0, skipped: 0, failed: 0 };
  for (const result of results) {
    const outcome = outcomeOf(result);
    count[outcome]++;
    sayOne(outcome, nameOf(result.name), result);
  }
  const total =
    count.planned > 0
      ? t('commands.repo.upAll.dryRunTotal', count)
      : t('commands.repo.upAll.total', count);
  if (count.failed > 0) {
    outputService.error(total);
    setExitCode(1);
  } else {
    outputService.success(total);
  }
  return true;
}
