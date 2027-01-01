/**
 * `rdc advisory list|show|check|import` (PLAN-ai-security-fixes-mobile Design F8, box CL1): the
 * curated, signed advisories Rediacc publishes, and the deterministic exposure check that runs an
 * advisory's probe spec over a repository's containers. Every advisory is verified under the shipped
 * signing keys before it is shown or probed; `check` makes no model call and reports an answer it
 * cannot read as unknown.
 */
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import {
  type CheckDeps,
  type CheckResult,
  pickAdvisory,
  runAdvisoryCheck,
} from '../services/advisory/check.js';
import {
  type AdvisorySourceDeps,
  defaultStorePath,
  FEED_PATH,
  importFeedFile,
  type LoadedAdvisories,
  loadAdvisories,
  type RefusedEntry,
} from '../services/advisory/source.js';
import { getEffectiveConfigName } from '../services/config/config-name.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { getOutputFormat, handleError } from '../utils/errors.js';

/** Shown for a refused entry that names no id. */
const UNKNOWN_ID = '?';

const defaultSourceDeps = (): AdvisorySourceDeps => ({
  fetchFeedPage: (since) =>
    accountServerFetch(
      since === undefined ? FEED_PATH : `${FEED_PATH}?since=${encodeURIComponent(since)}`,
      { noAuth: true }
    ),
  storePath: () => defaultStorePath(getEffectiveConfigName()),
});

function refusedLine(r: RefusedEntry): string {
  return t('advisory.refusedEntry', { id: r.id ?? UNKNOWN_ID, origin: r.origin, reason: r.reason });
}

/** Feed failures and refused entries go to stderr, so the table and the JSON stay clean. */
function warnLoad(loaded: LoadedAdvisories): void {
  if (loaded.feedError !== undefined) {
    outputService.warn(t('advisory.feedUnreachable', { error: loaded.feedError }));
  }
  for (const r of loaded.refused) outputService.warn(refusedLine(r));
}

export async function runAdvisoryList(deps = defaultSourceDeps()): Promise<void> {
  const loaded = await loadAdvisories(deps);
  warnLoad(loaded);
  const rows = loaded.advisories.map((a) => ({
    id: a.id,
    revision: a.revision,
    severity: a.severity,
    kev: a.kev,
    components: a.components.join(','),
    title: a.title,
    withdrawn: a.withdrawnAt !== null,
  }));
  if (getOutputFormat() === 'json') {
    outputService.print(
      { advisories: rows, refused: loaded.refused, feedError: loaded.feedError ?? null },
      'json'
    );
    return;
  }
  if (rows.length === 0) {
    outputService.print(t('advisory.none'));
    return;
  }
  outputService.print(rows, 'table');
}

export async function runAdvisoryShow(id: string, deps = defaultSourceDeps()): Promise<void> {
  const loaded = await loadAdvisories(deps);
  warnLoad(loaded);
  const full = pickAdvisory(loaded, id, { allowWithdrawn: true });
  if (getOutputFormat() === 'json') {
    outputService.print(full, 'json');
    return;
  }
  outputService.print(
    [
      `${full.id} r${full.revision}  ${full.severity}${full.kev ? '  KEV' : ''}  ${full.title}`,
      full.summary,
      t('advisory.showSources', { ids: full.sourceIds.join(', ') }),
      t('advisory.showComponents', { components: full.components.join(', ') }),
      t('advisory.showProbes', {
        probes: full.probe.probes.map((p) => `${p.id} (${p.kind}, ${p.component})`).join(', '),
      }),
      t('advisory.showPublished', { at: full.publishedAt }),
      ...(full.withdrawnAt === null ? [] : [t('advisory.showWithdrawn', { at: full.withdrawnAt })]),
    ].join('\n')
  );
}

async function defaultCheckDeps(): Promise<CheckDeps> {
  // Loaded here: the executor chain is heavy, and only `check` reaches a machine.
  const { repoRuntime } = await import('../services/advisory/runtime.js');
  const { configService } = await import('../services/config/config-resources.js');
  const source = defaultSourceDeps();
  return {
    load: () => loadAdvisories(source),
    repoRefs: async () => (await configService.listRepositories()).map((r) => r.name),
    runtimeFor: repoRuntime,
  };
}

function yesNo(v: boolean | null): string {
  if (v === null) return 'unknown';
  return v ? 'yes' : 'no';
}

function printCheck(result: CheckResult): void {
  if (getOutputFormat() === 'json') {
    outputService.print(result, 'json');
    return;
  }
  const { advisory } = result;
  outputService.info(
    t('advisory.checkHeader', {
      id: advisory.id,
      revision: advisory.revision,
      title: advisory.title,
    })
  );
  if (result.rows.length === 0) {
    outputService.print(t('advisory.checkNoContainers'));
  } else {
    outputService.print(
      result.rows.map((r) => ({
        repo: r.repo,
        container: r.container,
        image: r.image,
        component: r.component,
        version: r.version ?? '-',
        affected: r.affected,
        trigger: yesNo(r.trigger),
        reachable: yesNo(r.reachable),
        verdict: r.verdict,
      })),
      'table'
    );
  }
  for (const f of result.failures) {
    outputService.warn(t('advisory.checkRepoFailed', { repo: f.repo, error: f.error }));
  }
}

export async function runAdvisoryCheckCommand(
  id: string,
  refs: string[],
  deps?: CheckDeps
): Promise<void> {
  const result = await runAdvisoryCheck(id, refs, deps ?? (await defaultCheckDeps()));
  // A repository that could not be read leaves its verdict unknown, so the run is not a clean answer.
  if (result.failures.length > 0) setExitCode(1);
  printCheck(result);
}

export async function runAdvisoryImport(
  file: string,
  deps: Pick<AdvisorySourceDeps, 'storePath' | 'keys'> = defaultSourceDeps()
): Promise<void> {
  const result = await importFeedFile(file, deps);
  if (result.refused.length > 0 || result.imported.length + result.unchanged.length === 0) {
    setExitCode(1);
  }
  if (getOutputFormat() === 'json') {
    outputService.print(result, 'json');
    return;
  }
  if (result.refused.length > 0) {
    outputService.print(
      [t('advisory.importRefused', { file }), ...result.refused.map(refusedLine)].join('\n')
    );
    return;
  }
  if (result.imported.length + result.unchanged.length === 0) {
    outputService.print(t('advisory.importEmpty', { file }));
    return;
  }
  outputService.print(
    t('advisory.importDone', {
      imported: result.imported.length,
      unchanged: result.unchanged.length,
    })
  );
}

export function registerAdvisoryCommand(program: Command): void {
  const advisory = program
    .command('advisory')
    .summary(t('commands.advisory.descriptionShort'))
    .description(t('commands.advisory.description'));

  advisory
    .command('list')
    .summary(t('commands.advisory.list.descriptionShort'))
    .description(t('commands.advisory.list.description'))
    .action(async () => {
      try {
        await runAdvisoryList();
      } catch (error) {
        handleError(error);
      }
    });

  advisory
    .command('show')
    .summary(t('commands.advisory.show.descriptionShort'))
    .description(t('commands.advisory.show.description'))
    .argument('<advisory-id>', t('commands.advisory.advisoryIdArgument'))
    .action(async (id: string) => {
      try {
        await runAdvisoryShow(id);
      } catch (error) {
        handleError(error);
      }
    });

  advisory
    .command('check')
    .summary(t('commands.advisory.check.descriptionShort'))
    .description(t('commands.advisory.check.description'))
    .argument('<advisory-id>', t('commands.advisory.advisoryIdArgument'))
    .argument('[repo-ref...]', t('commands.advisory.check.repoRefArgument'))
    .action(async (id: string, refs: string[]) => {
      try {
        await runAdvisoryCheckCommand(id, refs);
      } catch (error) {
        handleError(error);
      }
    });

  advisory
    .command('import')
    .summary(t('commands.advisory.import.descriptionShort'))
    .description(t('commands.advisory.import.description'))
    .argument('<file>', t('commands.advisory.import.fileArgument'))
    .action(async (file: string) => {
      try {
        await runAdvisoryImport(file);
      } catch (error) {
        handleError(error);
      }
    });
}
