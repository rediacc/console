/**
 * `rdc datastore attach <ref> --to <other machine>`, the single-mounter relocation.
 *
 * renet's datastore registry is PER-MACHINE, and the record is the only place a
 * datastore's ceph pool and image are written down. The relocation branch used to
 * detach from the old holder and then attach on the new one, which cannot work on a
 * machine that has never seen the datastore: the attach failed with `datastore
 * "<ref>" is not registered on this machine` AFTER the detach had already happened,
 * so the datastore ended up attached NOWHERE. Found live by
 * `./run.sh drill license --legs b` on 2026-08-04.
 *
 * These assertions read the dispatch ORDER, because that is what was wrong. A check
 * on the final state would pass against the broken build too, on the one machine
 * that already had the record.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from './job-deps.js';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetDatastore = vi.hoisted(() => vi.fn());
const mockListDatastoreState = vi.hoisted(() => vi.fn());
const mockSetDatastoreState = vi.hoisted(() => vi.fn());
const mockForgetDatastore = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-datastores.js', () => ({
  assertCreatableName: vi.fn(),
  at: (state: Record<string, unknown>, ref: string) => state[ref],
  forgetDatastore: mockForgetDatastore,
  getDatastore: mockGetDatastore,
  listDatastoreState: mockListDatastoreState,
  listDatastores: vi.fn().mockResolvedValue([]),
  parseDatastoreRef: (ref: string) => {
    const [name, tag] = ref.split(':');
    return { name, tag };
  },
  recordDatastore: vi.fn(),
  reposInDatastore: vi.fn().mockResolvedValue([]),
  requireDatastoreHost: vi.fn(),
  setDatastoreState: mockSetDatastoreState,
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getCurrent: vi.fn().mockResolvedValue({}) },
}));

const mockExecute = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
}));

vi.mock('../../services/executor/local-executor.js', () => ({
  parseCapturedJson: (raw: string) => JSON.parse(raw),
}));

vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: { DATASTORE_ATTACH: 'datastore attach', DATASTORE_DETACH: 'datastore detach' },
}));

vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: vi.fn().mockResolvedValue(true) }));

vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), print: vi.fn() },
}));

vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => 'table',
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const { registerDatastoreCommands } = await import('../datastore.js');
const { resolveStepHandler } = await import('../../services/jobs/steps.js');
const { outputService } = await import('../../services/core/output.js');

const CEPH_RECORD = {
  name: 'tier1',
  backend: 'ceph',
  ceph: { pool: 'rediacc_rbd_pool', image: 'ds-tier1' },
  state: 'attached',
};

async function runDetach(ref: string, extra: string[] = []): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', 'detach', ref, ...extra]);
}

async function runAttach(ref: string, to: string, extra: string[] = []): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerDatastoreCommands(program);
  await program.parseAsync(['node', 'rdc', 'datastore', 'attach', ref, '--to', to, ...extra]);
}

/** The bridge verbs dispatched, in call order, with the machine each ran on. */
function dispatched(): { fn: string; machine: string; params: Record<string, unknown> }[] {
  return mockExecute.mock.calls.map((c) => ({
    fn: c[0].functionName,
    machine: c[0].machineName,
    params: c[0].params,
  }));
}

let restoreJobDeps: () => void;
const stepWarnings: string[] = [];

/** The relocation's later phases run as the first job's step, so a refusal there is a failed command (exit code 1) whose reason the step reports, not a throw out of the command body. */
async function runRefusedAttach(reason: RegExp): Promise<void> {
  await runAttach('tier1', 'machine-b');
  expect(process.exitCode).toBe(1);
  expect(stepWarnings.join('\n')).toMatch(reason);
}

beforeEach(() => {
  vi.clearAllMocks();
  stepWarnings.length = 0;
  restoreJobDeps = installJobDeps(
    (options) => mockExecute(options),
    (line) => stepWarnings.push(line)
  );
  mockGetDatastore.mockResolvedValue({ name: 'tier1' });
  mockListDatastoreState.mockResolvedValue({ tier1: { attachedTo: 'machine-a' } });
  mockSetDatastoreState.mockResolvedValue(undefined);
  mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
    Promise.resolve({
      success: true,
      stdout: functionName === 'datastore_list' ? JSON.stringify([CEPH_RECORD]) : '',
    })
  );
});

afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe('datastore attach — cross-machine relocation', () => {
  // The adopt comes before the DETACH, not merely before the attach. It writes one registry row, does no disk work, and is idempotent, so putting it first means nothing destructive has happened yet when a malformed record or an unreachable target fails the move, renet's own Adopt doc states this ordering rule for exactly this case (private/renet/pkg/datastore/adopt.go:22-28).
  it('adopts the record on the target before detaching the source', async () => {
    await runAttach('tier1', 'machine-b');

    expect(dispatched().map((d) => `${d.fn}@${d.machine}`)).toEqual([
      'datastore_list@machine-a',
      'datastore_adopt@machine-b',
      'datastore_detach@machine-a',
      'datastore_attach@machine-b',
    ]);
  });

  it('leaves the source attached when the target refuses the record', async () => {
    mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
      functionName === 'datastore_adopt'
        ? Promise.resolve({ success: false, error: 'unmarshal adopt record: unexpected end' })
        : Promise.resolve({
            success: true,
            stdout: functionName === 'datastore_list' ? JSON.stringify([CEPH_RECORD]) : '',
          })
    );

    await runRefusedAttach(/datastore_adopt/);

    expect(dispatched().map((d) => d.fn)).not.toContain('datastore_detach');
  });

  it('adopts a non-fork record as plain, carrying the whole record across', async () => {
    await runAttach('tier1', 'machine-b');

    const adopt = dispatched().find((d) => d.fn === 'datastore_adopt');
    expect(adopt?.params.name).toBe('tier1');
    expect(adopt?.params.plain).toBe(true);
    const ferried = JSON.parse(
      Buffer.from(String(adopt?.params.record_b64), 'base64').toString('utf8')
    );
    expect(ferried).toEqual(CEPH_RECORD);
  });

  it('refuses a local-backend datastore WITHOUT detaching it first', async () => {
    mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
      Promise.resolve({
        success: true,
        stdout:
          functionName === 'datastore_list'
            ? JSON.stringify([{ name: 'tier1', backend: 'local', state: 'attached' }])
            : '',
      })
    );

    await runRefusedAttach(/cannot reach them/);

    // The whole point: a refusal that arrives after the detach would have taken the datastore offline to tell the operator it could not be moved.
    expect(dispatched().map((d) => d.fn)).toEqual(['datastore_list']);
  });

  it('does not ferry anything when no machine has ever held the datastore', async () => {
    mockListDatastoreState.mockResolvedValue({});

    await runAttach('tier1', 'machine-b');

    expect(dispatched().map((d) => d.fn)).toEqual(['datastore_attach']);
  });
});

describe('datastore attach --force, when the machine that had the datastore is gone', () => {
  const RBD = {
    backend: { kind: 'rbd', pool: 'rediacc_rbd_pool', image: 'ds-tier1' },
    cluster: 'c1',
  };
  const down = () =>
    mockExecute.mockImplementation(({ machineName }: { machineName: string }) =>
      Promise.resolve(
        machineName === 'machine-a'
          ? { success: false, error: 'connect ETIMEDOUT', errorCode: 'EGRESS_UNREACHABLE' }
          : { success: true, stdout: '' }
      )
    );
  const steps = () => dispatched().map((d) => `${d.fn}@${d.machine}`);

  it.each([
    ['attached there', { attachedTo: 'machine-a' }],
    ['last held there', { lastHolder: 'machine-a' }],
  ])('%s: the target gets the row from the config and attaches by force', async (_name, state) => {
    mockGetDatastore.mockResolvedValue(RBD);
    mockListDatastoreState.mockResolvedValue({ tier1: state });
    down();
    await runAttach('tier1', 'machine-b', ['--force']);
    expect(steps()).toEqual([
      'datastore_list@machine-a',
      'datastore_adopt@machine-b',
      'datastore_attach@machine-b',
    ]);
    const [, adopt, attach] = dispatched();
    expect(JSON.parse(Buffer.from(String(adopt.params.record_b64), 'base64').toString())).toEqual({
      name: 'tier1',
      backend: 'ceph',
      ceph: { pool: 'rediacc_rbd_pool', image: 'ds-tier1', clusterName: 'ceph' },
      autoAttach: true,
      cluster: 'c1',
    });
    expect(attach.params).toMatchObject({ name: 'tier1', force: true });
    expect(mockSetDatastoreState).toHaveBeenCalledWith(
      'tier1',
      expect.objectContaining({ attachedTo: 'machine-b' })
    );
  });

  it('control: without --force nothing is taken from a machine that does not answer', async () => {
    mockGetDatastore.mockResolvedValue(RBD);
    down();
    await expect(runAttach('tier1', 'machine-b')).rejects.toThrow(/ETIMEDOUT/);
    expect(steps()).toEqual(['datastore_list@machine-a']);
  });

  it.each([
    ['its key is refused', { success: false, error: 'auth', errorCode: 'SSH_AUTH_FAILED' }],
    ['its registry cannot be read', { success: false, error: 'registry locked' }],
  ])('a machine that is there is not taken for dead: %s', async (_name, answer) => {
    mockGetDatastore.mockResolvedValue(RBD);
    mockExecute.mockResolvedValue(answer);
    await expect(runAttach('tier1', 'machine-b', ['--force'])).rejects.toThrow(
      /is there, but does not say what it holds/
    );
    expect(steps()).toEqual(['datastore_list@machine-a']);
  });

  describe('the old machine answers and does not let go', () => {
    const detach = (answer: () => Promise<unknown>) =>
      mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
        functionName === 'datastore_detach'
          ? answer()
          : Promise.resolve({
              success: true,
              stdout: functionName === 'datastore_list' ? JSON.stringify([CEPH_RECORD]) : '',
            })
      );
    afterEach(() => void vi.useRealTimers());

    it('it hangs, having lost Ceph: after two minutes the takeover goes on', async () => {
      mockGetDatastore.mockResolvedValue(RBD);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
      detach(() => {
        setImmediate(() => vi.advanceTimersByTime(131_000));
        return new Promise(() => undefined);
      });
      await runAttach('tier1', 'machine-b', ['--force', '--old-machine-is-gone']);
      expect(steps().at(-1)).toBe('datastore_attach@machine-b');
      expect(dispatched().at(-1)?.params).toMatchObject({ force: true, old_machine_is_gone: true });
    });

    it('it is gone by now: the takeover goes on', async () => {
      mockGetDatastore.mockResolvedValue(RBD);
      detach(() =>
        Promise.resolve({ success: false, error: 'x', errorCode: 'EGRESS_UNREACHABLE' })
      );
      await runAttach('tier1', 'machine-b', ['--force']);
      expect(steps().at(-1)).toBe('datastore_attach@machine-b');
    });

    it('it refuses, because apps still run there: the move stops, and nothing is shut out', async () => {
      mockGetDatastore.mockResolvedValue(RBD);
      detach(() => Promise.resolve({ success: false, error: 'holders still present' }));
      await expect(runAttach('tier1', 'machine-b', ['--force'])).rejects.toThrow(
        /holders still present/
      );
      expect(steps()).not.toContain('datastore_attach@machine-b');
      // The failure belongs to the command. A step reported as failed would stay on the ticket and run again days later.
      expect(stepWarnings).toEqual([]);
    });
  });

  it('a forced move that is found later runs nothing and says how to repeat it', async () => {
    const step = await resolveStepHandler('relocateDatastore');
    const found = (params: Record<string, string | boolean>) =>
      step({
        jobId: 'j1',
        machine: 'machine-a',
        state: 'succeeded',
        output: JSON.stringify([CEPH_RECORD]),
        params: { datastore: 'tier1', to: 'machine-b', detach: true, ...params },
      });
    await found({ force: true, forcedMove: 'of-another-process' });
    await found({ force: true }); // planned by an rdc from before the id
    expect(steps()).toEqual([]);
    expect(vi.mocked(outputService.warn).mock.calls.flat().join('\n')).toContain(
      'rdc datastore attach tier1 --to machine-b --force'
    );
    // Also the one this process has carried out itself.
    mockGetDatastore.mockResolvedValue(RBD);
    await runAttach('tier1', 'machine-b', ['--force']);
    const [call] = mockExecute.mock.calls.filter(([o]) => o.jobSteps?.length);
    const { params } = call[0].jobSteps[0];
    expect(params).toMatchObject({ force: true, forcedMove: expect.any(String) });
    mockExecute.mockClear();
    await found(params);
    expect(steps()).toEqual([]);
    // Control: without --force the step still runs for whoever finds it.
    await found({});
    expect(steps()).toContain('datastore_attach@machine-b');
  });

  it('a machine that was installed anew has no row: the target gets it from the config', async () => {
    mockGetDatastore.mockResolvedValue(RBD);
    mockExecute.mockResolvedValue({ success: true, stdout: '[]' });
    await runAttach('tier1', 'machine-b', ['--force']);
    expect(steps()).toEqual([
      'datastore_list@machine-a',
      'datastore_adopt@machine-b',
      'datastore_attach@machine-b',
    ]);
    expect(dispatched().at(-1)?.params).toMatchObject({ force: true });
    expect(outputService.warn).toHaveBeenCalledWith(expect.stringContaining('does not know it'));
    // Control: without --force the missing row still stops the move.
    mockExecute.mockClear();
    await runRefusedAttach(/not in machine-a's registry/);
    expect(steps()).toEqual(['datastore_list@machine-a']);
  });

  it('hands the word about an old machine on, and only together with --force', async () => {
    mockGetDatastore.mockResolvedValue(RBD);
    down();
    await runAttach('tier1', 'machine-b', ['--force', '--old-machine-is-gone']);
    expect(dispatched().at(-1)?.params).toMatchObject({ force: true, old_machine_is_gone: true });
    mockListDatastoreState.mockResolvedValue({});
    await runAttach('tier1', 'machine-b', ['--old-machine-is-gone']);
    expect(dispatched().at(-1)?.params).not.toHaveProperty('old_machine_is_gone');
  });

  it('control: a machine that answers gives the datastore up itself, and nothing is forced', async () => {
    mockGetDatastore.mockResolvedValue(RBD);
    await runAttach('tier1', 'machine-b', ['--force']);
    expect(dispatched().at(-1)?.params).not.toHaveProperty('force');
    expect(steps().slice(1)).toEqual([
      'datastore_list@machine-a',
      'datastore_adopt@machine-b',
      'datastore_detach@machine-a',
      'datastore_attach@machine-b',
    ]);
  });

  it.each([
    ['a local datastore', { backend: { kind: 'local', machine: 'machine-a', path: '/x' } }],
    ['a fork', { ...RBD, parent: { datastore: 'tier0' } }],
  ])('%s cannot be taken over, and nothing changes', async (_name, record) => {
    mockGetDatastore.mockResolvedValue(record);
    down();
    const writes = 'parent' in record ? ['--writes', 'ceph'] : [];
    await expect(runAttach('tier1', 'machine-b', ['--force', ...writes])).rejects.toThrow(
      'parent' in record
        ? /is a fork.*rdc datastore fork tier0 --tag/
        : /cannot be taken over without it/
    );
    expect(steps()).toEqual(['datastore_list@machine-a']);
  });

  it('repeats a takeover the config already records, which without --force is nothing to do', async () => {
    mockListDatastoreState.mockResolvedValue({ tier1: { attachedTo: 'machine-b' } });
    await runAttach('tier1', 'machine-b');
    expect(steps()).toEqual([]);
    await runAttach('tier1', 'machine-b', ['--force']);
    expect(steps()).toEqual(['datastore_attach@machine-b']);
  });
});

// The DETACHED arm. A datastore that is attached nowhere still has its registry row on exactly one machine, the one that last held it, so attaching it somewhere else needs the same ferry, minus the detach there is nothing to do. Without `lastHolder` the CLI has no idea which registry to read, and the attach fails "not registered on this machine" exactly as the attached case used
// to.
describe('datastore attach — relocation from a DETACHED state', () => {
  beforeEach(() => {
    mockListDatastoreState.mockResolvedValue({ tier1: { lastHolder: 'machine-a' } });
  });

  it('ferries from the last holder, and detaches nothing', async () => {
    await runAttach('tier1', 'machine-b');

    expect(dispatched().map((d) => `${d.fn}@${d.machine}`)).toEqual([
      'datastore_list@machine-a',
      'datastore_adopt@machine-b',
      'datastore_attach@machine-b',
    ]);
  });

  it('skips the ferry when the last holder IS the target', async () => {
    mockListDatastoreState.mockResolvedValue({ tier1: { lastHolder: 'machine-b' } });

    await runAttach('tier1', 'machine-b');

    // The plain attach records the new holder and carries the last one, since the state entry is replaced whole and `lastHolder` is never cleared.
    expect(mockSetDatastoreState).toHaveBeenCalledTimes(1);
    expect(mockSetDatastoreState).toHaveBeenCalledWith(
      'tier1',
      expect.objectContaining({ attachedTo: 'machine-b', mounted: true, lastHolder: 'machine-b' })
    );

    // machine-b already has the row; re-reading and re-adopting it would be two
    // pointless round trips on the common re-attach-where-it-was path.
    expect(dispatched().map((d) => d.fn)).toEqual(['datastore_attach']);
  });

  it('refuses a local-backend datastore before adopting anything', async () => {
    mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
      Promise.resolve({
        success: true,
        stdout:
          functionName === 'datastore_list'
            ? JSON.stringify([{ name: 'tier1', backend: 'local', state: 'detached' }])
            : '',
      })
    );

    await runRefusedAttach(/cannot reach them/);

    expect(dispatched().map((d) => d.fn)).toEqual(['datastore_list']);
  });

  // The mirror of the attached arm's control. There is no detach to protect here, so what must not happen is the ATTACH: a target whose registry never took the record would otherwise be asked to mount a name it still does not know, and renet's "not registered on this machine" would be blamed on the attach rather than on the adopt that actually failed.
  it('never attaches when the target refuses the ferried record', async () => {
    mockExecute.mockImplementation(({ functionName }: { functionName: string }) =>
      functionName === 'datastore_adopt'
        ? Promise.resolve({ success: false, error: 'unmarshal adopt record: unexpected end' })
        : Promise.resolve({
            success: true,
            stdout: functionName === 'datastore_list' ? JSON.stringify([CEPH_RECORD]) : '',
          })
    );

    await runRefusedAttach(/datastore_adopt/);

    const fns = dispatched().map((d) => d.fn);
    expect(fns).not.toContain('datastore_attach');
    expect(fns).not.toContain('datastore_detach');
  });
});

// The other half of the detached arm: nothing can ferry from a machine nobody wrote down. Detach used to erase the state entry outright, which is why a detached datastore could never be attached anywhere else.
describe('datastore detach records the last holder', () => {
  it('replaces the attachment state with the machine that held it', async () => {
    await runDetach('tier1');

    expect(mockSetDatastoreState).toHaveBeenCalledWith('tier1', { lastHolder: 'machine-a' });
  });

  it('forgets the datastore entirely on --discard', async () => {
    await runDetach('tier1', ['--discard', '-y']);

    // forgetDatastore clears the resource record AND the state entry, so the lastHolder written a moment earlier goes with it, correct, because there is no longer a datastore to relocate.
    expect(mockForgetDatastore).toHaveBeenCalledWith('tier1');
  });
});
