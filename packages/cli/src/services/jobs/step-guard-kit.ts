/** What the guards of the stored steps are made of (step-guards.ts). */

import { personConfirms } from '../../utils/person-here.js';
import type { Scalar, StepContext } from './steps-support.js';
import type { OpenReason } from './ticket-store.js';

export interface Refusal {
  /** One sentence without its period. */
  why: string;
  /** The command or commands that do it now. Absent when the newer state simply stands. */
  repeat?: string;
  /** Not decided: `nobody` could be asked, or something that would tell was `silent`. The step stays on its ticket. */
  open?: OpenReason;
}

/** What has to be asked before the step may run. */
export interface Question {
  ask: string;
  /** What the answer is about, when the question does not say all of it. */
  about?: string;
  /** For the refusal, when nobody says yes. */
  repeat?: string;
}

export interface StepGuard {
  /** What the step will do, for the message: "the deletion of repository "x"". */
  what(params: Record<string, Scalar>): string;
  /** What it acts on, read when the step is planned. A throw stops the command before anything has happened. */
  identity(params: Record<string, Scalar>, machine: string): Promise<string>;
  /**
   * The command or commands that do it now, for a refusal that has found the same object still there. Never for another one of
   * the same name: following the advice would then harm that one. Undefined when whoever reads it may not run it.
   */
  repeat?(params: Record<string, Scalar>, machine: string): string | undefined;
  /** For a record: the command that shows what it says now. */
  look?(params: Record<string, Scalar>): string;
  /** The command does no harm to whatever has the name by now: it starts it. Then an older rdc's ticket gets the advice too. */
  repeatIsSafe?: boolean;
  /** Undefined: go ahead. A question is put to the person, and after a yes this runs once more. */
  check(ctx: StepContext, meant: string): Promise<Refusal | Question | undefined>;
}

/** JSON with sorted keys, so two reads of the same record compare equal. */
export function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v
  );
}

/** What an answer is about. After a yes and the claim the guard looks again, and the answer holds for the same question only. */
export const questionKey = ({ ask, about }: Question): string => stable([ask, about ?? null]);

/** Ask what a guard wants to know. Undefined after a yes. */
export async function refusedBy(asked: Question): Promise<Refusal | undefined> {
  const answer = await personConfirms(asked.ask);
  if (answer) return undefined;
  const repeat = asked.repeat ? { repeat: asked.repeat } : {};
  return answer === undefined
    ? { why: 'nobody could be asked', open: 'nobody', ...repeat }
    : { why: 'the answer was no', ...repeat };
}

export async function repoRecord(ref: string) {
  const { configService } = await import('../config/config-resources.js');
  return configService.getRepository(ref);
}

export async function repoIdentity(ref: string): Promise<string> {
  const record = await repoRecord(ref);
  return stable({
    guid: record?.repositoryGuid ?? null,
    placement: record?.placement ?? null,
  });
}

export const guidOf = (meant: string): string =>
  String((JSON.parse(meant) as { guid?: unknown }).guid);

/** The row of a datastore in a machine's registry, undefined when it has none. */
export async function datastoreRow(ref: string, machine: string) {
  const [{ getExecutor }, { parseCapturedJson }] = await Promise.all([
    import('../executor/executor-factory.js'),
    import('../executor/renet-output.js'),
  ]);
  const listed = await getExecutor().execute({
    functionName: 'datastore_list',
    machineName: machine,
    params: {},
    captureOutput: true,
    quietSpinners: true,
    probe: true,
  });
  if (!listed.success) {
    throw new Error(`Machine "${machine}" does not say which datastores it has: ${listed.error}`);
  }
  const rows = parseCapturedJson<Record<string, unknown>[]>(listed.stdout ?? '');
  return rows.find((row) => row.name === ref);
}

/** The datastore's id, or for one from before ids its image or pool file. */
export function datastoreIdentity(row: Record<string, unknown>): string {
  const { datastoreId, backend, ceph, local } = row;
  return stable(datastoreId ? { datastoreId } : { backend, ceph, local });
}

export async function datastoreHint(ref: string): Promise<string> {
  const { listDatastoreState } = await import('../config/config-datastores.js');
  return stable((await listDatastoreState())[ref] ?? null);
}

/** The guard's own command for this step. */
export function repeatOf(guard: StepGuard, ctx: StepContext): string | undefined {
  return guard.repeat?.(ctx.params, ctx.machine);
}
