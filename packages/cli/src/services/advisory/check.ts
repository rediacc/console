/**
 * `rdc advisory check <advisory-id> [<repo-ref>...]` as a service (PLAN-ai-security-fixes-mobile
 * Design F8): find the advisory, verify its signature, then run its probe spec over every running
 * container of each repository. The signature is checked before any runtime is built: an advisory
 * that does not verify never reaches a machine.
 */
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { type ContainerRuntime, type ContainerVerdict, checkRepository } from './probe-engine.js';
import type { LoadedAdvisories } from './source.js';
import type { VerifiedAdvisory } from './trust.js';

export interface CheckDeps {
  load: () => Promise<LoadedAdvisories>;
  /** Every repository of the active config, for a check with no refs. */
  repoRefs: () => Promise<string[]>;
  runtimeFor: (ref: string) => Promise<{ repo: string; runtime: ContainerRuntime }>;
}

export interface RepoFailure {
  repo: string;
  error: string;
}

export interface CheckResult {
  advisory: { id: string; revision: number; title: string; severity: string; kev: boolean };
  rows: ContainerVerdict[];
  /** Repositories whose containers could not be listed; their verdict is unknown. */
  failures: RepoFailure[];
}

/** The verified advisory named `id`, or a refusal that says why there is none. */
export function pickAdvisory(
  loaded: LoadedAdvisories,
  id: string,
  options: { allowWithdrawn?: boolean } = {}
): VerifiedAdvisory {
  const advisory = loaded.advisories.find((a) => a.id === id);
  if (advisory) {
    if (advisory.withdrawnAt !== null && !options.allowWithdrawn) {
      throw new CliExitError(ERROR_CODES.VALIDATION_ERROR, t('advisory.withdrawn', { id }));
    }
    return advisory;
  }
  const refused = loaded.refused.find((r) => r.id === id);
  if (refused) {
    throw new CliExitError(
      ERROR_CODES.VALIDATION_ERROR,
      t('advisory.refused', { id, reason: refused.reason, origin: refused.origin })
    );
  }
  throw new CliExitError(
    ERROR_CODES.NOT_FOUND,
    loaded.feedError === undefined
      ? t('advisory.notFound', { id })
      : t('advisory.notFoundFeedDown', { id, error: loaded.feedError })
  );
}

export async function runAdvisoryCheck(
  id: string,
  refs: string[],
  deps: CheckDeps
): Promise<CheckResult> {
  const advisory = pickAdvisory(await deps.load(), id);
  const targets = refs.length > 0 ? refs : await deps.repoRefs();
  const rows: ContainerVerdict[] = [];
  const failures: RepoFailure[] = [];
  for (const ref of targets) {
    try {
      const { repo, runtime } = await deps.runtimeFor(ref);
      rows.push(...(await checkRepository(advisory, repo, runtime)));
    } catch (error) {
      failures.push({ repo: ref, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return {
    advisory: {
      id: advisory.id,
      revision: advisory.revision,
      title: advisory.title,
      severity: advisory.severity,
      kev: advisory.kev,
    },
    rows,
    failures,
  };
}
