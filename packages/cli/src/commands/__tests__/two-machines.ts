/**
 * Two machines that remember, for the tests of the week and of a move: the old home, which keeps a disk aside and notes how far
 * its move is, and the new one, where a copy waits or lives. They stand in for renet alone. The config, its store and the way
 * from a name to a machine are the real ones in the tests that use this.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { JobPreconditionRefusedError } from '../../services/executor/job-refusals.js';
import { judgedKeyOf, loadContextRepositories } from '../../services/executor/vault-inputs.js';
import { buildRepositories } from '../../services/renet/renet-vault-sections.js';

export const SHOP = '0b1e2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
export const TEST = '33333333-3333-4333-8333-333333333333';
export const OLD = 'r401a';
export const NEW = 'r401b';
export const END = '2099-01-01T20:15:00Z';

/**
 * What a machine has of a disk. `decided` and `released`: aside by a move that is not done. `moved`: aside by one that is.
 * `waiting`: a copy without a name, which cannot start. `both`: in use, and an older disk aside; `bothEndless`: that one has no end.
 */
export type State =
  'both' | 'bothEndless' | 'lives' | 'kept' | 'moved' | 'decided' | 'released' | 'waiting';

export interface Call {
  functionName: string;
  machineName: string;
  params: Record<string, unknown>;
  /** The start condition that rdc has put on this job. */
  expect?: string;
}

export const machines = {
  /** `machine/guid` and what the machine has of it. */
  disks: new Map<string, State>(),
  /** The disks in use whose app is stopped. */
  stopped: new Set<string>(),
  /** The renet of both knows an app with two disks. An older one says nothing of them. */
  knowsTwo: true as boolean,
  /** A call of this function gets no answer. */
  breaks: undefined as string | undefined,
  /** When the disk in use and the older one beside it were written last. */
  writes: { lastWriteHere: null, lastWriteAside: null } as Record<string, string | null>,
  /** What the start of a job of this function throws. */
  refuses: undefined as { functionName: string; error: Error } | undefined,
  calls: [] as Call[],
  /** The calls that ended in rdc, because no GUID was found for the name. */
  neverSent: [] as Call[],
  /** What the failing move says of the app on the machine that it was to leave. */
  failed: undefined as string | undefined,
};

export const guidOf = (name: string): string => (name === 'shop:test' ? TEST : SHOP);

/** renet takes GUIDs alone (requireRepoGUIDs). */
const guidIn = (ref: unknown): string => {
  const said = String(ref);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(said)) {
    throw new Error(`the machine takes GUIDs only: ${said}`);
  }
  return said;
};
const isBoth = (state: State | undefined) => state === 'both' || state === 'bothEndless';
const isLiving = (state: State | undefined) => state === 'lives' || isBoth(state);

const nameOf = (guid: string) => (guid === TEST ? 'shop:test' : 'shop');
const at = (machine: string, guid: string) => machines.disks.get(`${machine}/${guid}`);
const put = (machine: string, guid: string, state: State) =>
  machines.disks.set(`${machine}/${guid}`, state);

const STEPS: Partial<Record<State, string>> = {
  decided: 'decided',
  released: 'released',
  moved: 'started',
};

function placeOf(guid: string): string {
  const here = at(OLD, guid);
  if (here === 'decided') return 'between';
  return here === 'released' || here === 'moved' ? 'there' : 'here';
}

const familyNow = () =>
  [SHOP, TEST].map((one) => ({
    guid: one,
    name: nameOf(one),
    place: placeOf(one),
    command: at(OLD, one) === 'moved' ? null : `rdc repo migrate shop --to ${NEW}`,
  }));

function moveOf(guid: string): object | null {
  const step = STEPS[at(OLD, guid) ?? 'kept'];
  if (step === undefined) return null;
  return { to: NEW, step, keepSource: false, family: familyNow(), needs: [] };
}

export const entry = (guid: string, state: State, machine = OLD) => ({
  guid,
  name: nameOf(guid),
  datastore: WK_DATASTORE_PATH,
  until: END,
  earliestEnd: END,
  movedTo: state in STEPS ? NEW : null,
  move: machine === OLD ? moveOf(guid) : null,
  problem: null,
  problemText: null,
  reservedPorts: [],
  reservedPortsText: null,
  ...(machines.knowsTwo && { livesHere: isBoth(state) }),
  ...(isBoth(state) && machines.writes),
  ...(state === 'bothEndless' && { until: null, earliestEnd: null, endless: true }),
});

const ok = (value: unknown) => ({ success: true, exitCode: 0, stdout: JSON.stringify(value) });
const refuse = (guid: string, code: string, more: object = {}) => ({
  success: false,
  exitCode: 1,
  stderr: JSON.stringify({ code, message: `machine: ${code}`, guid, appStopped: false, ...more }),
});
const movedAnswer = (guid: string) => ({
  state: 'aside',
  kept: { ...entry(guid, 'moved'), endless: false },
  move: moveOf(guid),
});

function undelete(machine: string, guid: string, params: Call['params']) {
  const state = at(machine, guid);
  if (state === undefined || state === 'waiting') return refuse(guid, 'not_found');
  if (state in STEPS && params.although_moved !== true) {
    return refuse(guid, 'moved', { movedTo: NEW });
  }
  put(machine, guid, 'lives');
  const networkId = { old: 11712, new: 11712 };
  const searched = { done: false, complete: false, files: [], why: null };
  return ok({ ...entry(guid, 'lives'), networkId, searched, needs: [], dockerGrants: null });
}

function migrate(guid: string, params: Call['params']) {
  const phases = [{ name: 'bulk', transferredBytes: 1, transferMs: 1 }];
  if (params.firstCopyOnly) {
    put(NEW, guid, 'waiting');
    return ok({ migrate_result: { phases, firstCopyOnly: true } });
  }
  put(OLD, guid, 'released');
  put(NEW, guid, 'lives');
  const result = { phases, downtimeMs: 1, source: movedAnswer(guid) };
  return {
    ...ok({ migrate_result: result }),
    steps: [{ name: 'cutover_complete', duration_ms: 1 }],
  };
}

/** The step of a move, or a refusal when the disk is not `from` there. */
function step(guid: string, from: State, to: State, there?: State) {
  if (at(OLD, guid) !== from) return refuse(guid, 'not_moving');
  put(OLD, guid, to);
  if (there) put(NEW, guid, there);
  return ok(movedAnswer(guid));
}

function deletedList(machine: string, repository: unknown) {
  const here = [...machines.disks]
    .filter(([place]) => place.startsWith(`${machine}/`))
    .map(([place, state]) => ({ guid: place.split('/')[1], state }));
  const deleted = here
    .filter(({ state }) => state !== 'lives' && state !== 'waiting')
    .map(({ guid, state }) => entry(guid, state, machine));
  const arriving = here
    .filter(({ state }) => state === 'waiting')
    .map(({ guid }) => ({ guid, datastore: WK_DATASTORE_PATH, size: null }));
  const lives = repository === undefined ? null : isLiving(at(machine, guidIn(repository)));
  return ok({ deleted, error: null, lives, arriving });
}

function living(machine: string) {
  return ok(
    [SHOP, TEST]
      .filter((guid) => isLiving(at(machine, guid)))
      .map((guid) => ({
        ...{ name: guid, repo_name: nameOf(guid), network_id: 11712 },
        ...{
          is_fork: guid === TEST,
          containers_running: !machines.stopped.has(`${machine}/${guid}`),
        },
        last_start: '2026-12-24T09:30:00Z',
      }))
  );
}

/** Ends what lies aside, and that alone. One whose move is undecided only by the word of a person. */
function endDisk(machine: string, guid: string, params: Call['params']) {
  const state = at(machine, guid);
  if (state === 'bothEndless' && params.by !== 'person') {
    return refuse(guid, 'old_disk_undecided', machines.writes);
  }
  if (isBoth(state)) put(machine, guid, 'lives');
  else machines.disks.delete(`${machine}/${guid}`);
  return ok({ ...entry(guid, 'kept'), now: true });
}

/** Each of them would have to know which of two disks is meant. */
const NEEDS_ONE_DISK: ReadonlySet<string> = new Set([
  ...['repository_delete', 'repository_delete_keep', 'repository_migrate'],
  ...['repository_move_finish', 'repository_move_confirm'],
]);

function answer({ functionName, machineName, params }: Call): unknown {
  const guid = params.repository === undefined ? '' : guidIn(params.repository);
  const state = at(machineName, guid);
  if (isBoth(state) && NEEDS_ONE_DISK.has(functionName)) {
    return refuse(guid, 'old_disk_aside', { ...machines.writes, earliestEnd: END });
  }
  switch (functionName) {
    case 'network_used':
      return ok([]);
    case 'repository_list':
      return living(machineName);
    case 'repository_deleted_list':
      return deletedList(machineName, params.repository);
    case 'repository_delete_keep':
      if (state === 'lives') put(machineName, guid, 'kept');
      return ok({ ...entry(guid, 'kept'), sizeOnlyHere: null, alreadyAside: state !== 'lives' });
    case 'repository_delete':
      machines.disks.delete(`${machineName}/${guid}`);
      return ok({});
    case 'repository_delete_end':
      return endDisk(machineName, guid, params);
    case 'repository_undelete':
      return undelete(machineName, guid, params);
    case 'repository_arriving_drop':
      if (state === 'waiting') machines.disks.delete(`${machineName}/${guid}`);
      return ok({ guid, dropped: state === 'waiting', lives: state === 'lives' });
    case 'repository_migrate':
      return migrate(guid, params);
    case 'repository_move_finish':
      return step(guid, 'decided', 'released', 'lives');
    case 'repository_move_confirm':
      return step(guid, 'released', 'moved');
    case 'repository_up':
      return state === 'lives' ? ok({}) : refuse(guid, 'not_found');
    case 'repository_policy_get':
      return ok({ egress: { effective: 'registry', shells: 'bound', parked: true } });
    default:
      return ok({ ids: [] });
  }
}

/**
 * What goes to the machine for a call: the GUID, found by the real code of the executor from the config of this moment. A name that
 * the config does not have live is no GUID, and then nothing is sent.
 */
async function onTheWire({ params }: Call): Promise<string | undefined> {
  if (params.repository === undefined) return undefined;
  const { configs } = await loadContextRepositories();
  return buildRepositories(params, configs, await judgedKeyOf(params, configs)).repoGuid;
}

/** The executor with a machine at its end. Like renet, it refuses a job whose repository is not in its place when the call expects it. */
export async function execute(call: Call): Promise<unknown> {
  let repository: string | undefined;
  try {
    repository = await onTheWire(call);
  } catch (error) {
    machines.neverSent.push(call);
    return { success: false, exitCode: 1, error: (error as Error).message, neverSent: true };
  }
  return await onMachine({
    ...call,
    params: { ...call.params, ...(repository && { repository }) },
  });
}

function onMachine(call: Call): Promise<unknown> {
  machines.calls.push(call);
  if (machines.refuses?.functionName === call.functionName) {
    return Promise.reject(machines.refuses.error);
  }
  if (call.functionName === machines.breaks) {
    const said = machines.failed && {
      migrate_failed: { source: machines.failed, family: familyNow() },
    };
    const stdout = said ? JSON.stringify(said) : undefined;
    return Promise.resolve({ success: false, exitCode: 255, error: 'connection lost', stdout });
  }
  const guid = call.params.repository === undefined ? '' : guidIn(call.params.repository);
  if (call.expect === 'repo_present' && !isLiving(at(call.machineName, guid))) {
    const refusal = { expect: 'repo_present', repository: nameOf(guid), message: '' };
    return Promise.reject(
      new JobPreconditionRefusedError(
        { ...refusal, machine: call.machineName } as never,
        call.machineName
      )
    );
  }
  return Promise.resolve(answer(call));
}
