/**
 * `repo admin autostart list`: the read job and the step that renders its payload. Split out of
 * repo-extended.ts to keep file size within limits.
 */
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { runCommandJob } from '../services/jobs/command-job.js';
import { requireStepOutput } from '../services/jobs/step-output.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { machineNamedDatastores } from '../services/repo/repo-location.js';
import { getOutputFormat } from '../utils/errors.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';
import { assertMachineExists } from './_validate.js';
import { parseDatastorePruneOutput } from './datastore-prune-parser.js';
import { settleRepoJob } from './repo-job-outcome.js';

interface AutostartListPayload {
  service_installed?: boolean;
  service_enabled?: boolean;
  repositories?: AutostartEntry[] | null;
}

interface AutostartEntry {
  name: string;
  enabled: boolean;
  on_disk: boolean;
  state?: string;
}

/** The name the machine's own datastore goes by. */
const DEFAULT_DATASTORE = 'default';

/** The autostart repositories of the machine's named datastores, and the datastores that could not be asked. */
interface NamedAutostart {
  repositories: (AutostartEntry & { datastore: string })[];
  unread: { datastore: string; reason: string }[];
}

/** The autostart repositories of one datastore, the default one when none is named; throws renet's reason when it cannot be listed. */
export async function listDatastore(
  machineName: string,
  datastore?: string
): Promise<AutostartEntry[]> {
  const answer = await getExecutor().execute({
    functionName: 'repository_autostart_list',
    machineName,
    ...(datastore !== undefined && { datastore }),
    params: {},
    captureOutput: true,
    quietSpinners: true,
    // The listing is read here: `--background` must not hand back a ticket in its place.
    probe: true,
  });
  if (!answer.success) throw new Error(answer.error ?? answer.stderr?.trim());
  const payload = parseDatastorePruneOutput(answer.stdout ?? '') as AutostartListPayload;
  return payload.repositories ?? [];
}

/** Stands for every datastore but the default one, when the machine could not say which it has. */
const ALL_OTHERS = '*';

/**
 * renet lists one datastore per call, so each attached named datastore is asked in turn. A detached one is not asked,
 * because renet would answer from the empty folder under its mount point, and it is reported instead.
 */
async function listNamedDatastores(machineName: string): Promise<NamedAutostart> {
  let named: Awaited<ReturnType<typeof machineNamedDatastores>>;
  try {
    named = await machineNamedDatastores(machineName);
  } catch (error) {
    // The apps of the default datastore are read already, so they are shown, and the gap is named.
    const reason = error instanceof Error ? error.message : String(error);
    return { repositories: [], unread: [{ datastore: ALL_OTHERS, reason }] };
  }
  const { attached, detached } = named;
  const result: NamedAutostart = {
    repositories: [],
    unread: detached.map((datastore) => ({
      datastore,
      reason: t('commands.repo.admin.autostart.list.datastoreDetached'),
    })),
  };
  for (const { name: datastore, path } of attached) {
    try {
      const entries = await listDatastore(machineName, path);
      result.repositories.push(...entries.map((r) => ({ ...r, datastore })));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      result.unread.push({
        datastore,
        reason: reason || t('commands.repo.admin.autostart.list.failed'),
      });
    }
  }
  return result;
}

/** The autostart repositories of every datastore of the machine. */
export async function listAllDatastores(
  machineName: string
): Promise<{ repositories: AutostartEntry[]; unread: { reason: string }[] }> {
  const own = await listDatastore(machineName);
  const named = await listNamedDatastores(machineName);
  return { repositories: [...own, ...named.repositories], unread: named.unread };
}

/** What a person reads of a datastore whose apps the list does not have. */
const unreadText = ({ datastore, reason }: NamedAutostart['unread'][number]): string =>
  datastore === ALL_OTHERS
    ? t('commands.repo.admin.autostart.list.datastoresUnknown', { reason })
    : t('commands.repo.admin.autostart.list.datastoreNotRead', { datastore, reason });

/** The coded state renet reports for a repo whose last start used managed secrets (left down for a client start). */
export const NEEDS_SECRETS = 'needs-secrets';

export interface AutostartListOptions {
  machine: string;
  cluster?: string;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

/** `repo autostart list`, fetch the renet payload and render it. */
export async function handleAutostartList(options: AutostartListOptions): Promise<void> {
  await assertMachineExists(options.machine);
  outputService.info(
    t('commands.repo.admin.autostart.list.starting', { machine: options.machine })
  );

  // One read job; the table is its success step, so a ticket handed back early prints nothing half-done.
  const outcome = await runCommandJob(
    'repo admin autostart list',
    {
      functionName: 'repository_autostart_list',
      machineName: options.machine,
      params: {},
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
      captureOutput: true,
    },
    [planStep('renderAutostartList', { machine: options.machine })]
  );
  settleRepoJob(
    'repo admin autostart list',
    outcome,
    outcome.result.error ?? t('commands.repo.admin.autostart.list.failed')
  );
}

/** The `renderAutostartList` step: print the payload the `repository_autostart_list` job produced. */
bindStepHandler('renderAutostartList', async ({ output, params }) => {
  // renet relays a single JSON object with `[repository_autostart_list]` line prefixes, same shape the prune parser extracts.
  const text = requireStepOutput(output, 'repo admin autostart list');
  if (text === undefined) return;
  const payload = parseDatastorePruneOutput(text) as AutostartListPayload;
  const named = await listNamedDatastores(String(params.machine));
  const repositories = [
    ...(payload.repositories ?? []).map((r) => ({ ...r, datastore: DEFAULT_DATASTORE })),
    ...named.repositories,
  ];
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print(
      {
        ...payload,
        repositories,
        ...(named.unread.length > 0 && { unread_datastores: named.unread }),
      },
      format
    );
    return;
  }

  const resolve = createGuidResolver(await loadGuidMap());
  const rows = repositories.map((r) => ({
    repository: resolve(r.name),
    guid: r.name,
    datastore: r.datastore,
    enabled: r.enabled ? 'yes' : 'no',
    onDisk: r.on_disk ? 'yes' : 'no',
    state:
      r.state === NEEDS_SECRETS ? t('commands.repo.admin.autostart.list.stateNeedsSecrets') : '-',
  }));

  if (rows.length === 0) {
    outputService.info(
      t('commands.repo.admin.autostart.list.empty', { machine: String(params.machine) })
    );
  } else {
    outputService.print(rows, 'table');
  }
  for (const gap of named.unread) outputService.warn(unreadText(gap));
  if (rows.some((r) => r.state !== '-')) {
    outputService.info(t('commands.repo.admin.autostart.list.needsSecretsHint'));
  }
  outputService.info(
    t('commands.repo.admin.autostart.list.service', {
      installed: payload.service_installed ? 'yes' : 'no',
      enabled: payload.service_enabled ? 'yes' : 'no',
    })
  );
});
