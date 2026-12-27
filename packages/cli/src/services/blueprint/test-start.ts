/**
 * The test start: what an app has to show before anybody else may reach it.
 *
 * It turns healthy within its time, writes nothing outside the kept folders, starts as a copy the way a restored backup does, and comes back with its data after its containers were deleted. The copy runs while the app itself is stopped, so the test needs the memory of one app and not of two.
 */

import type { PlannedProgram } from './install-plan.js';
import type {
  ContainerWrite,
  InstallDeps,
  KeptData,
  ProgramState,
  RepoTarget,
  TestCheck,
} from './install-types.js';
import type { Made } from './undo.js';

/** The tag of the copy; it is gone when the test is over. */
export const COPY_TAG = 'install-test';

const POLL_MS = 10_000;
const SPARE_SECONDS = 60;

/** A part of the test that was not passed. The reason of a failed call stays in `cause` and is never shown. */
export class TestStartError extends Error {
  override name = 'TestStartError';
  constructor(
    readonly check: TestCheck,
    options?: ErrorOptions
  ) {
    super(`The test start stopped at: ${check}`, options);
  }
}

async function during<T>(check: TestCheck, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw error instanceof TestStartError ? error : new TestStartError(check, { cause: error });
  }
}

/** All time limits together: a chain of programs that wait for each other is never slower. */
export const startLimitSeconds = (programs: readonly PlannedProgram[]): number =>
  programs.reduce((sum, program) => sum + program.startSeconds, SPARE_SECONDS);

/** Asks again until the answer is yes or the time is over. */
export async function waitFor(
  isReady: () => Promise<boolean>,
  limitSeconds: number,
  { now, sleep }: InstallDeps['clock']
): Promise<boolean> {
  const end = now() + limitSeconds * 1000;
  for (;;) {
    if (await isReady()) return true;
    if (now() >= end) return false;
    await sleep(POLL_MS);
  }
}

const isInside = (folder: string, path: string): boolean =>
  path === folder || path.startsWith(`${folder}/`);

/** What every container may write: process files, and the name cache some images fill at their start. */
const PASSING_FOLDERS = ['/run', '/var/run', '/var/cache/nscd'] as const;

/** Writes that a restart would lose. A folder is no write of its own when the entry only leads to another one or to a kept folder. */
export function strayWrites(
  writes: readonly ContainerWrite[],
  kept: Readonly<Record<string, readonly string[]>>
): ContainerWrite[] {
  return writes.filter(({ service, path, change }) => {
    if (change === 'deleted') return false;
    const mounts = Object.hasOwn(kept, service) ? kept[service] : [];
    if ([...PASSING_FOLDERS, ...mounts].some((folder) => isInside(folder, path))) return false;
    const others = writes.filter((w) => w.service === service && w.path !== path);
    return ![...mounts, ...others.map((w) => w.path)].some((below) => isInside(path, below));
  });
}

/** What a program counts as that has no container. */
const NOT_THERE = 'stopped';

/**
 * Whether a copy runs. The engine stops the timers and workers of a copy, so that it sends no mail twice; a program without a check that somebody stopped is therefore as it should be. One that crashed is started again and never reads as stopped.
 */
function copyRuns(programs: readonly PlannedProgram[], states: readonly ProgramState[]): boolean {
  return programs
    .filter((program) => !program.isIdle)
    .every(({ name, hasCheck }) => {
      const state = states.find((one) => one.service === name)?.state ?? NOT_THERE;
      return hasCheck ? state === 'healthy' : state === 'running' || state === 'stopped';
    });
}

/** Whether what was kept before is there afterwards. */
const isKept = (before: KeptData, after: KeptData): boolean =>
  before.settings === after.settings &&
  Object.entries(before.folders).every(
    ([folder, files]) => files === 0 || (after.folders[folder] ?? 0) > 0
  );

interface TestStart {
  target: RepoTarget;
  programs: readonly PlannedProgram[];
  /** The kept folders, by their names in `data/`. */
  folders: string[];
  /** Holds the copy while there is one, so that an undo finds it. */
  made: Made;
}

async function testCopy({ target, programs, made }: TestStart, deps: InstallDeps): Promise<void> {
  const { machine, engine, clock } = deps;
  const copy = await machine.copy(target, COPY_TAG, (started) => {
    made.copy = started;
  });
  // Without a hold of its own the copy would get an address.
  if (!(await engine.routeHold(copy, 'status')).held) throw new TestStartError('copy');
  await machine.stop(target);
  await machine.start(copy);
  const isUp = async () => copyRuns(programs, await machine.programs(copy));
  if (!(await waitFor(isUp, startLimitSeconds(programs), clock))) throw new TestStartError('copy');
  await machine.remove(copy);
  made.copy = undefined;
}

export async function testStart(test: TestStart, deps: InstallDeps): Promise<void> {
  const { target, programs, folders } = test;
  const { machine, engine, clock } = deps;
  const turnsGreen = async (check: TestCheck) => {
    const isGreen = async () => (await machine.health(target)) === 'green';
    const isUp = await during(check, () => waitFor(isGreen, startLimitSeconds(programs), clock));
    if (!isUp) throw new TestStartError(check);
  };

  await turnsGreen('health');
  await during('writes', async () => {
    const kept = Object.fromEntries(programs.map(({ name, mounts }) => [name, mounts]));
    const stray = strayWrites(await engine.writesOutside(target, kept), kept);
    if (stray.length > 0) throw new TestStartError('writes');
  });
  const before = await during('data', () => machine.kept(target, folders));
  await during('copy', () => testCopy(test, deps));
  await during('restart', () => machine.start(target));
  await turnsGreen('restart');
  const after = await during('data', () => machine.kept(target, folders));
  if (!isKept(before, after)) throw new TestStartError('data');
}
