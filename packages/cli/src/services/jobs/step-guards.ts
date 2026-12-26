/**
 * What a stored step may still do when it runs later than it was meant to.
 *
 * A step that failed, or whose command died, stays on its ticket for up to a week, and any later interactive rdc command
 * runs it (finished-notice.ts). By then the person may have gone on: the repository has another image, the datastore is in
 * use again, the source of a migrate was started again. So a step that deletes, moves or overwrites something needs BOTH:
 *
 *   - what it acts on is still exactly what was meant. {@link withIdentities} writes that down when the step is planned, as
 *     the param `meant`, and the guard compares it right before the step runs. A ticket from an rdc without it
 *     counts as "cannot tell".
 *   - it is run by the command that planned it (`ctx.own`), or a person at a terminal answers a question that names what
 *     would be deleted (personConfirms, step-guard-kit.ts).
 *
 * When it no longer fits, or the person says no, the step does nothing, says so once, and names the command that does it. It
 * counts as settled then. When nobody can be asked, or a machine does not say what is needed, it is not decided: the step
 * stays on its ticket, unclaimed, for `rdc job wait`.
 *
 * After a yes the step is claimed and the guard looks once more, and what it found is what the handler gets (`meant`). A guarded step is stored under
 * a name that an rdc without guards does not know (guardedName).
 */

import { setExitCode } from '../core/request-context.js';
import {
  datastoreHint,
  datastoreIdentity,
  datastoreRow,
  guidOf,
  type Question,
  questionKey,
  type Refusal,
  refusedBy,
  repeatOf,
  repoIdentity,
  repoRecord,
  type StepGuard,
  stable,
} from './step-guard-kit.js';
import { LATER_GUARDS } from './step-guards-records.js';
import {
  guardedName,
  optStr,
  type PlannedStep,
  type StepContext,
  stepNameOf,
  str,
} from './steps-support.js';
import type { OpenReason } from './ticket-store.js';

/** The step param that says what exactly was meant. */
const MEANT = 'meant';

const GUARDS: Record<string, StepGuard> = {
  ...LATER_GUARDS,

  settleRepoDelete: {
    what: (p) =>
      `the config entry and the cloud backups of the deleted repository "${str(p, 'repo')}"`,
    identity: (p) => repoIdentity(str(p, 'repo')),
    repeat: (p) =>
      [
        'rdc repo delete',
        str(p, 'repo'),
        p.archiveConfig === true && '--archive-config',
        p.purgeBackups === true && '--purge-backups',
      ]
        .filter(Boolean)
        .join(' '),
    async check(ctx, meant) {
      const repo = str(ctx.params, 'repo');
      const repeat = repeatOf(this, ctx);
      if ((await repoIdentity(repo)) !== meant) {
        // Not the command: it would delete whoever has the name now. The old backups have a name of their own.
        return {
          why: `"${repo}" in the config is another repository now, or has moved`,
          ...(ctx.params.purgeBackups === true
            ? { repeat: `rdc backup purge --lineage ${guidOf(meant)}` }
            : {}),
        };
      }
      if (ctx.own) return undefined;
      const machine = optStr(ctx.params, 'machine') ?? ctx.machine;
      const { row, blind } = await repoRow(repo, guidOf(meant), machine);
      if (row === undefined && !blind) {
        return {
          why: `machine "${machine}" does not say whether the repository exists again`,
          open: 'silent',
        };
      }
      if (row) return { why: `the repository exists on "${machine}" again`, repeat };
      const question = aboutTheDeleted(
        `"${repo}" (${guidOf(meant)})`,
        machine,
        blind,
        ctx.params.purgeBackups
      );
      return { ask: question, ...(repeat ? { repeat } : {}) };
    },
  },

  migratePlacement: {
    what: (p) => `the new place of repository "${str(p, 'repo')}"`,
    identity: (p) => repoIdentity(str(p, 'repo')),
    look: (p) => `rdc repo status ${str(p, 'repo')}`,
    async check(ctx, meant) {
      if (ctx.params.finalMember === false || ctx.own) return undefined;
      const [repo, target] = [str(ctx.params, 'repo'), str(ctx.params, 'machine')];
      const now = await repoIdentity(repo);
      if (now === stable({ guid: guidOf(meant), placement: { machine: target } })) return undefined;
      if (now !== meant) {
        return { why: `"${repo}" in the config is another repository now, or has moved since` };
      }
      const source = ctx.machine;
      // The source is complete, and somebody may have started it again and worked there. The copy would be the older one then.
      const since = sinceTheCopy(source, target, await repoRow(repo, guidOf(meant), source));
      return {
        ask: `Repository "${repo}" was copied from "${source}" to "${target}", and the config still has it on "${source}". ${since} Use the copy on "${target}" from now on?`,
      };
    },
  },

  // Late, it starts the repository at its new home and leaves the source alone (commands/repo-migrate-result.ts).
  migrateComplete: {
    what: (p) => `the start of the migrated repository "${str(p, 'ref')}" on "${str(p, 'target')}"`,
    identity: async (p) =>
      stable({ guid: (await repoRecord(str(p, 'ref')))?.repositoryGuid ?? null }),
    repeat: (p) => `rdc repo up ${str(p, 'ref')}`,
    repeatIsSafe: true,
    async check(ctx, meant) {
      if (ctx.own) return undefined;
      const [ref, target] = [str(ctx.params, 'ref'), str(ctx.params, 'target')];
      const repeat = repeatOf(this, ctx);
      const record = await repoRecord(ref);
      if (record?.repositoryGuid !== guidOf(meant)) {
        return { why: `"${ref}" in the config is another repository now`, repeat };
      }
      return stable(record.placement ?? null) === stable({ machine: target })
        ? undefined
        : { why: `the config has "${ref}" at another place`, repeat };
    },
  },

  setDatastoreState: {
    what: (p) => `the record of where datastore "${str(p, 'datastore')}" is attached`,
    identity: (p) => datastoreHint(str(p, 'datastore')),
    repeat: (p) => `rdc datastore status ${str(p, 'datastore')}`,
    repeatIsSafe: true,
    async check(ctx, meant) {
      if (ctx.own || (await datastoreHint(str(ctx.params, 'datastore'))) === meant)
        return undefined;
      return {
        why: 'the datastore has been attached or detached since',
        repeat: repeatOf(this, ctx),
      };
    },
  },

  deleteDatastoreTail: {
    what: (p) => `the deletion of datastore "${str(p, 'datastore')}"`,
    async identity(p, machine) {
      const ref = str(p, 'datastore');
      const row = await datastoreRow(ref, machine);
      if (!row) {
        throw new Error(
          `Datastore "${ref}" is not in ${machine}'s registry. Nothing has been changed.`
        );
      }
      return datastoreIdentity(row);
    },
    // Attached first: `datastore delete` of a detached one drops only its record and leaves the data on the machine.
    repeat: (p, machine) =>
      `rdc datastore attach ${str(p, 'datastore')} --to ${machine}, and then rdc datastore delete ${str(p, 'datastore')}`,
    async check(ctx, meant) {
      const ref = str(ctx.params, 'datastore');
      const repeat = repeatOf(this, ctx);
      const row = await datastoreRow(ref, ctx.machine);
      if (!row || datastoreIdentity(row) !== meant) {
        return { why: `"${ref}" on "${ctx.machine}" is another datastore now, or gone` };
      }
      if (row.state !== 'detached') return { why: 'the datastore is attached again' };
      if (ctx.own) return undefined;
      if (!row.datastoreId) {
        return {
          why: 'it is from before datastores had an id, so it cannot be told from a new one of the same name',
        };
      }
      const { childDatastores, listDatastoreState, reposInDatastore } = await import(
        '../config/config-datastores.js'
      );
      // The step before this one cleared the entry, and every attach and detach since has written one.
      if ((await listDatastoreState())[ref] as unknown) {
        return { why: 'the datastore has been used since' };
      }
      const users = [...(await reposInDatastore(ref)), ...(await childDatastores(ref))];
      if (users.length > 0) return { why: `it is used by ${users.join(', ')}` };
      const elsewhere = await otherConfigsWith(ref, String(row.datastoreId));
      if (elsewhere) return elsewhere;
      const { readHolds, sayHolds } = await import('../repo/datastore-delete-guard.js');
      const holds = readHolds(ctx.params.holds);
      const list = holds ? 'The list of the machine from right before the detach: ' : '';
      const question = `Datastore "${ref}" (${meant}) is detached on "${ctx.machine}", so the machine cannot look into it now. ${list}${sayHolds(holds)} DELETE IT FOR GOOD, with everything in it?`;
      return { ask: question, ...(repeat ? { repeat } : {}) };
    },
  },
};

/**
 * What another config of this workstation knows about a datastore of that name, as a reason to leave it alone; undefined when
 * none uses it. A config record has no datastore id, so the name decides, and a config that cannot be read counts as a use.
 */
async function otherConfigsWith(ref: string, id: string): Promise<Refusal | undefined> {
  const [{ configFileStorage }, { configService }] = await Promise.all([
    import('../../adapters/config-file-storage.js'),
    import('../config/config-resources.js'),
  ]);
  const current = configService.getCurrentName();
  for (const name of await configFileStorage.list()) {
    if (name === current) continue;
    const resources = await configFileStorage
      .load(name)
      .then((config) => config.resources)
      .catch(() => undefined);
    if (!resources) {
      return {
        why: `config "${name}" cannot be read, and it may use datastore ${id}`,
        open: 'silent',
      };
    }
    const placed = Object.values(resources.repositories ?? {}).some(
      ({ placement }) => placement && 'datastore' in placement && placement.datastore === ref
    );
    if (placed) return { why: `config "${name}" has repositories on a datastore "${ref}"` };
  }
  return undefined;
}

/** What a machine says about a repository. */
interface RepoSeen {
  /** Null when the repository is not there; undefined when nothing has said so. */
  row?: Record<string, unknown> | null;
  /** Why no machine will ever say it, where asking once more is no use. */
  blind?: string;
}

function aboutTheDeleted(
  repo: string,
  machine: string,
  blind: string | undefined,
  purge: unknown
): string {
  const doubt = blind ? `RDC CANNOT SEE WHETHER IT EXISTS AGAIN: ${blind}. ` : '';
  const backups =
    purge === true ? 'DELETE ITS CLOUD BACKUPS FOR GOOD' : 'let its cloud backups expire';
  return `Repository ${repo} was deleted on "${machine}". ${doubt}Settle its config entry and ${backups}?`;
}

/** For the question about the new place. None of these says that all is well: a stop leaves no trace of what ran before it. */
function sinceTheCopy(source: string, target: string, { row, blind }: RepoSeen): string {
  const lost = `what was written there since the copy is not on "${target}"`;
  if (row?.mounted) return `IT WAS STARTED AGAIN ON "${source}": ${lost}.`;
  const unknown = `Whether it ran there in between is not known; ${lost}.`;
  if (row) return `It is stopped on "${source}" now. ${unknown}`;
  if (row === null) return `"${source}" does not have it any more. ${unknown}`;
  return blind
    ? `this CLI cannot see it on "${source}": ${blind}. ${unknown}`
    : `"${source}" does not say whether it was started there again. ${unknown}`;
}

async function repoRow(ref: string, guid: string, machine: string): Promise<RepoSeen> {
  const [{ recordedDatastoreMount }, { probeRepoRow }, { listDatastores }] = await Promise.all([
    import('../../utils/repo-executor.js'),
    import('../repo/repo-mount-check.js'),
    import('../config/config-datastores.js'),
  ]);
  const placement = (await repoRecord(ref))?.placement;
  // The listing knows docker repositories only.
  if (placement && 'datastore' in placement) {
    const datastore = (await listDatastores())[placement.datastore] as
      | { cluster?: string }
      | undefined;
    if (!datastore)
      return { blind: `the config has no record of datastore "${placement.datastore}"` };
    if (datastore.cluster) {
      return {
        blind: `it belongs to cluster "${datastore.cluster}", and a machine lists docker repositories only`,
      };
    }
  }
  const datastore = await recordedDatastoreMount(ref);
  return { row: await probeRepoRow(guid, machine, { datastore }) };
}

/** The plan with what each guarded step is meant for. Read before the job starts, so it is what the person sees now. */
export function withIdentities(steps: PlannedStep[], machine: string): Promise<PlannedStep[]> {
  return Promise.all(
    steps.map(async (step) => {
      const guard = GUARDS[step.name] as StepGuard | undefined;
      if (!guard) return step;
      return {
        ...step,
        name: guardedName(step.name),
        params: { ...step.params, [MEANT]: await guard.identity(step.params, machine) },
      };
    })
  );
}

const OLD_TICKET =
  'the command that planned it was an older rdc, which did not write down what exactly was meant';

/** What a guard has decided about a step. */
export interface Verdict {
  /** The line to print instead of running it; undefined when it may run. */
  refusal?: string;
  /** The step stays on its ticket, since nothing is decided. */
  open?: OpenReason;
  /** The question that a person has answered with yes. */
  answered?: string;
}

function sentence(guard: StepGuard, ctx: StepContext, { why, repeat, open }: Refusal): string {
  const job = ctx.jobId === '' ? '' : `job ${ctx.jobId}: `;
  const now = guard.look?.(ctx.params);
  const next = open
    ? [
        `It stays open. ${open === 'nobody' ? 'A person finishes it at a terminal' : 'Try it again'} with: rdc job wait ${ctx.jobId}`,
        repeat && `The command for it alone: ${repeat}`,
        `Drop it with: rdc job dismiss ${ctx.jobId}`,
      ]
    : [
        repeat && `If it is still wanted: ${repeat}`,
        now && `See what is recorded now with: ${now}`,
      ];
  return [
    `${job}nothing was done about ${guard.what(ctx.params)}, because ${why}`,
    ...next.filter(Boolean),
  ].join('. ');
}

/** The guard's own look, or the reason why it could not. Only a late step is put back: the command itself fails with the error. */
async function lookAgain(
  guard: StepGuard,
  ctx: StepContext,
  meant: string
): Promise<Refusal | Question | undefined> {
  try {
    return await guard.check(ctx, meant);
  } catch (error) {
    if (ctx.own) throw error;
    return { why: error instanceof Error ? error.message : String(error), open: 'silent' };
  }
}

function refuse(guard: StepGuard, ctx: StepContext, refusal: Refusal): Verdict {
  if (ctx.own) setExitCode(1);
  return {
    refusal: sentence(guard, ctx, refusal),
    ...(refusal.open ? { open: refusal.open } : {}),
  };
}

/** What a ticket without `meant` gets. */
function refuseOld(guard: StepGuard, ctx: StepContext): Verdict {
  const repeat = guard.repeatIsSafe ? repeatOf(guard, ctx) : undefined;
  return refuse(guard, ctx, { why: OLD_TICKET, ...(repeat ? { repeat } : {}) });
}

/**
 * Whether a step may run. `answered` is the answer that a call before the claim has got: it is not asked for again, and it
 * holds only while the question is still the same.
 */
export async function judgeStep(
  name: string,
  ctx: StepContext,
  answered?: string
): Promise<Verdict> {
  const guard = GUARDS[stepNameOf(name)] as StepGuard | undefined;
  if (!guard) return {};
  const no = (refusal: Refusal) => refuse(guard, ctx, refusal);
  const meant = optStr(ctx.params, MEANT);
  if (meant === undefined) return refuseOld(guard, ctx);
  const found = await lookAgain(guard, ctx, meant);
  if (!found) return {};
  if ('why' in found) return no(found);
  const key = questionKey(found);
  if (answered !== undefined) {
    return answered === key ? {} : no({ why: 'something changed while the question was open' });
  }
  const refused = await refusedBy(found);
  return refused ? no(refused) : { answered: key };
}

export const guardedSteps = (): string[] => Object.keys(GUARDS);

/** Everything the refusals of a step may tell the person to run. */
export function adviceOf(step: string, params: StepContext['params'], machine: string): string[] {
  const guard = GUARDS[step];
  return [guard.repeat?.(params, machine), guard.look?.(params)].filter(
    (line) => line !== undefined
  );
}
