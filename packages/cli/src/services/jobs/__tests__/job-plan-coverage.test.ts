/**
 * JOB_PLANS covers the machine plane (PLAN-detached-jobs J0b, C3).
 *
 * Every command whose contract `plane` is `machine` either has a job plan (its form, lock class, timeout class and
 * conversion box, per the J0b audit) or a listed section 24 exception with a reason. The set is keyed on `plane`,
 * not on `detachable`, because J2 changes `detachable`; a new machine-plane command with neither fails here.
 *
 * The lock classes are renet's: each plan's class is read against private/renet/pkg/jobs/overlap.go, the table and
 * fallback rules renet applies at `job start`. A missing overlap.go throws rather than skipping, because a class check
 * that quietly does not run is the failure this exists to prevent.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import type { DeleteCall } from '../../../commands/repo-delete-week.js';
import { LONG_TIMEOUT_FUNCTIONS } from '../../executor/renet-command.js';
import {
  JOB_EXCEPTIONS,
  JOB_PLANS,
  type JobPlan,
  LOCK_CLASSES,
  TIMEOUT_CLASSES,
} from '../plans.js';

const OVERLAP_GO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../../../private/renet/pkg/jobs/overlap.go'
);

interface OverlapModel {
  classes: Set<string>;
  byName: Map<string, string>;
  readSuffixes: string[];
  machineScopeWithoutRepo: string[];
  classFor(fn: string): string;
  classForJob(fn: string, repoGuid: string): string;
}

/** What a delete sends, from the type of the call: a new function does not compile here until it is named. */
const DELETE_FUNCTIONS: Record<DeleteCall['functionName'], true> = {
  repository_delete: true,
  repository_delete_keep: true,
  repository_delete_end: true,
};

const functionsOf = (plan: JobPlan): string[] => [
  ...(plan.fn ? [plan.fn] : []),
  ...(plan.orFn ?? []),
];

function quoted(list: string): string[] {
  return [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** A TypeScript reading of overlap.go's ClassFor and ClassForJob, from the Go source itself. */
function loadOverlap(): OverlapModel {
  const src = readFileSync(OVERLAP_GO, 'utf8');
  const ident = new Map<string, string>();
  for (const m of src.matchAll(/^\s*(Class\w+)\s+LockClass\s*=\s*"([^"]+)"/gm))
    ident.set(m[1], m[2]);
  const commands = new Map<string, string>();
  for (const m of src.matchAll(/^\s*(Command\w+)\s*=\s*"([^"]+)"/gm)) commands.set(m[1], m[2]);

  const table = /var classByName = map\[string\]LockClass\{([\s\S]*?)\n\}/.exec(src)?.[1];
  if (!table) throw new Error('overlap.go: classByName table not found');
  const byName = new Map<string, string>();
  for (const m of table.matchAll(/^\s*(?:"([^"]+)"|(Command\w+))\s*:\s*(Class\w+),/gm)) {
    const name = m[1] ?? commands.get(m[2]);
    const cls = ident.get(m[3]);
    if (!name || !cls) throw new Error(`overlap.go: unresolved entry ${m[0].trim()}`);
    byName.set(name, cls);
  }

  const readSuffixes = quoted(/var readSuffixes = \[\]string\{([\s\S]*?)\}/.exec(src)?.[1] ?? '');
  const machineScopeWithoutRepo = quoted(
    /var machineScopeWithoutRepo = \[\]string\{([\s\S]*?)\}/.exec(src)?.[1] ?? ''
  );
  // The literal "scheduled" label is not a class a job can have (overlap.go classScheduled).
  const classes = new Set([...ident.values()]);

  const classFor = (fn: string): string => {
    const listed = byName.get(fn);
    if (listed) return listed;
    if (fn.endsWith('_all')) return 'machine-exclusive';
    if (fn.startsWith('machine_check_')) return 'read';
    if (readSuffixes.some((s) => fn.endsWith(s))) return 'read';
    if (fn.startsWith('repository_')) return 'repo-exclusive';
    return 'read';
  };
  const classForJob = (fn: string, repoGuid: string): string =>
    repoGuid === '' && machineScopeWithoutRepo.includes(fn) ? 'machine-shared' : classFor(fn);

  return { classes, byName, readSuffixes, machineScopeWithoutRepo, classFor, classForJob };
}

const byText = (a: string, b: string): number => a.localeCompare(b);

/** The commands with neither a plan nor a listed section 24 exception. */
function unplanned(
  commands: readonly string[],
  plans: Readonly<Record<string, unknown>>,
  exceptions: Readonly<Record<string, string>>
): string[] {
  return commands.filter((cmd) => !(cmd in plans) && !(cmd in exceptions));
}

const overlap = loadOverlap();
const machinePlane = CLI_CONTRACT.commands
  .filter((c) => c.plane === 'machine')
  .map((c) => c.pathKey)
  .sort(byText);

/**
 * The lock the J0b audit asks for each plan whose lock overlap.go cannot vouch for (a lockGap). overlap.go is no
 * oracle here, so the audited class is pinned: a changed lock must change this table in the same diff.
 */
const GAP_LOCKS: Readonly<Record<string, string>> = {
  'backup schedule': 'machine-exclusive',
  'plan refresh': 'machine-exclusive',
  'plan status': 'read',
};

/** A plan with no `fn` is checked through the name it reads its lock from, or the gap it declares. */
function fnlessMismatches(cmd: string, plan: JobPlan): string[] {
  const { lockFrom, lockGap } = plan;
  if (lockFrom && lockGap) return [`${cmd}: names both lockFrom and lockGap`];
  if (lockFrom) {
    const listed = overlap.byName.get(lockFrom);
    if (!listed) return [`${cmd}: lockFrom ${lockFrom} is not in overlap.go`];
    return listed === plan.lock ? [] : [`${cmd}: ${plan.lock} != ${listed} (${lockFrom})`];
  }
  if (lockGap) return gapMismatches(cmd, plan.lock, lockGap);
  return [`${cmd}: no fn, so it needs lockFrom or lockGap`];
}

/** A lockGap holds while overlap.go still gives what it says, it is a real gap or an unlisted name, and the lock is the audited one. */
function gapMismatches(
  cmd: string,
  lock: string,
  lockGap: NonNullable<JobPlan['lockGap']>
): string[] {
  const actual = overlap.classForJob(lockGap.runs, 'guid');
  if (actual !== lockGap.overlap) {
    return [
      `${cmd}: overlap.go gives ${lockGap.runs} ${actual}, the declared gap says ${lockGap.overlap}`,
    ];
  }
  if (overlap.byName.has(lockGap.runs) && actual === lock) {
    return [
      `${cmd}: overlap.go lists ${lockGap.runs} as ${actual} like its lock, so it is a lockFrom`,
    ];
  }
  const audited = GAP_LOCKS[cmd];
  if (audited === undefined) return [`${cmd}: a new lockGap needs its audited lock in GAP_LOCKS`];
  return lock === audited ? [] : [`${cmd}: lock ${lock} != audited ${audited}`];
}

/** How a plan's declared classes differ from overlap.go's, for the job with and without a repository. */
function classMismatches(cmd: string, plan: JobPlan): string[] {
  if (!plan.fn) return fnlessMismatches(cmd, plan);
  const found: string[] = [];
  const repoScoped = overlap.classForJob(plan.fn, 'guid');
  if (plan.lock !== repoScoped) found.push(`${cmd}: ${plan.lock} != ${repoScoped}`);
  const machineScoped = overlap.classForJob(plan.fn, '');
  const declared = plan.lockWithoutRepo ?? plan.lock;
  if (machineScoped !== repoScoped && declared !== machineScoped) {
    found.push(`${cmd} without a repo: ${declared} != ${machineScoped}`);
  }
  return found;
}

describe('JOB_PLANS coverage', () => {
  it('reads a real overlap table, not an empty one', () => {
    expect(overlap.classes.size).toBeGreaterThanOrEqual(6);
    expect(overlap.byName.size).toBeGreaterThan(40);
    expect(overlap.readSuffixes).toContain('_list');
    expect(overlap.machineScopeWithoutRepo).toContain('repository_trim');
    expect(machinePlane.length).toBeGreaterThan(90);
  });

  it('every machine-plane contract command has a plan or a listed exception', () => {
    expect(unplanned(machinePlane, JOB_PLANS, JOB_EXCEPTIONS)).toEqual([]);
  });

  it('control: a machine-plane command with no plan and no exception fails the coverage check', () => {
    // The check is only worth its green if a command it does not know about turns it red.
    expect(unplanned([...machinePlane, 'repo planted'], JOB_PLANS, JOB_EXCEPTIONS)).toEqual([
      'repo planted',
    ]);
    const withoutUp = Object.fromEntries(
      Object.entries(JOB_PLANS).filter(([command]) => command !== 'repo up')
    );
    expect(unplanned(machinePlane, withoutUp, JOB_EXCEPTIONS)).toEqual(['repo up']);
    // A listed exception, and a plan, each cover their command.
    expect(
      unplanned(['repo planted'], JOB_PLANS, { 'repo planted': 'a reason long enough to count' })
    ).toEqual([]);
    expect(unplanned(['repo up'], JOB_PLANS, {})).toEqual([]);
  });

  it('no command has both a plan and an exception', () => {
    expect(Object.keys(JOB_PLANS).filter((p) => p in JOB_EXCEPTIONS)).toEqual([]);
  });

  it('names no command outside the machine plane', () => {
    const known = new Set(machinePlane);
    const stale = [...Object.keys(JOB_PLANS), ...Object.keys(JOB_EXCEPTIONS)].filter(
      (p) => !known.has(p)
    );
    expect(stale).toEqual([]);
  });

  it('every exception carries a reason', () => {
    for (const [cmd, reason] of Object.entries(JOB_EXCEPTIONS)) {
      expect(reason.trim().length, cmd).toBeGreaterThan(10);
    }
  });

  it('the lock classes are exactly renet’s', () => {
    expect([...LOCK_CLASSES].sort(byText)).toEqual([...overlap.classes].sort(byText));
  });

  it('every plan uses a renet lock class and a section 20 timeout class', () => {
    for (const [cmd, plan] of Object.entries(JOB_PLANS)) {
      expect(overlap.classes.has(plan.lock), `${cmd} lock ${plan.lock}`).toBe(true);
      if (plan.lockWithoutRepo) {
        expect(overlap.classes.has(plan.lockWithoutRepo), `${cmd} lockWithoutRepo`).toBe(true);
      }
      expect(TIMEOUT_CLASSES, `${cmd} timeout`).toContain(plan.timeout);
    }
  });

  it('the plan of repo delete names every function a delete sends, each with its lock', () => {
    const plan = JOB_PLANS['repo delete'];
    expect(functionsOf(plan).sort(byText)).toEqual(Object.keys(DELETE_FUNCTIONS).sort(byText));
    for (const fn of functionsOf(plan)) expect(overlap.classFor(fn), fn).toBe(plan.lock);
  });

  it('a plan never names the short class for a renet function of the long one', () => {
    const short = Object.entries(JOB_PLANS)
      .filter(([, p]) => p.timeout !== '24h')
      .filter(([, p]) => functionsOf(p).some((fn) => LONG_TIMEOUT_FUNCTIONS.has(fn)))
      .map(([cmd]) => cmd);
    expect(short).toEqual([]);
  });

  it('a plan that names its renet function carries the class overlap.go gives it', () => {
    const mismatched = Object.entries(JOB_PLANS).flatMap(([cmd, plan]) =>
      classMismatches(cmd, plan)
    );
    expect(mismatched).toEqual([]);
  });

  it('a plan with no renet function says why (a new command kind or a multi-function chain)', () => {
    for (const [cmd, plan] of Object.entries(JOB_PLANS)) {
      if (plan.fn) continue;
      expect(plan.note?.trim().length ?? 0, `${cmd} has no fn and no note`).toBeGreaterThan(10);
    }
  });

  it('a plan with no fn is checked against overlap.go through lockFrom or a named lockGap', () => {
    const fnless = Object.entries(JOB_PLANS).filter(([, plan]) => !plan.fn);
    expect(fnless.map(([cmd]) => cmd)).toContain('plan refresh');
    expect(fnless.flatMap(([cmd, plan]) => classMismatches(cmd, plan))).toEqual([]);
  });

  it('a wrong lock on a plan with no fn is caught', () => {
    const wrongFrom: JobPlan = {
      form: 'command-kind',
      lock: 'repo-exclusive',
      timeout: '10m',
      box: 'J17',
      lockFrom: 'backup-status',
    };
    expect(classMismatches('x', wrongFrom)).toHaveLength(1);
    const staleGap: JobPlan = {
      form: 'single',
      lock: 'repo-exclusive',
      timeout: '10m',
      box: 'J16',
      lockGap: { runs: 'kube_delete', overlap: 'read' },
    };
    expect(classMismatches('x', staleGap)).toHaveLength(1);
    const bare: JobPlan = { form: 'single', lock: 'read', timeout: '10m', box: 'J16' };
    expect(classMismatches('x', bare)).toHaveLength(1);
  });

  it('a wrong lock on a lockGap plan is caught against its audited class', () => {
    // infra-push is a named kind with its own class, so a wrong lock on its plan is caught through fn.
    const infraPush = JOB_PLANS['machine infra push'];
    expect(infraPush.fn).toBe('infra-push');
    expect(classMismatches('machine infra push', { ...infraPush, lock: 'read' })).toHaveLength(1);
    const refresh = JOB_PLANS['plan refresh'];
    expect(refresh.lockGap).toBeDefined();
    expect(classMismatches('plan refresh', { ...refresh, lock: 'repo-shared' })).toHaveLength(1);
    // A gap over a name overlap.go lists, with the class it already gives, is no gap.
    const listedNoGap: JobPlan = {
      form: 'command-kind',
      lock: 'machine-shared',
      timeout: '10m',
      box: 'J17',
      lockGap: { runs: 'backup-unit', overlap: 'machine-shared' },
    };
    expect(classMismatches('backup schedule', listedNoGap)).toEqual([
      'backup schedule: overlap.go lists backup-unit as machine-shared like its lock, so it is a lockFrom',
    ]);
    // A new gap has no audited class yet.
    expect(classMismatches('new gap', { ...refresh })).toEqual([
      'new gap: a new lockGap needs its audited lock in GAP_LOCKS',
    ]);
  });

  it('the J4 verbs are the nine J0 verbs', () => {
    const j4 = Object.entries(JOB_PLANS)
      .filter(([, plan]) => plan.box === 'J4')
      .map(([cmd]) => cmd)
      .sort(byText);
    expect(j4).toEqual([
      'backup restore',
      'backup snapshot',
      'backup verify',
      'repo down',
      'repo fork',
      'repo migrate',
      'repo pull',
      'repo push',
      'repo up',
    ]);
  });

  it('machine enrol stays an exception: a password login is never a spooled job', () => {
    expect(JOB_EXCEPTIONS['machine enrol']).toMatch(/password[\s\S]*never enter a job spool/);
    expect(Object.keys(JOB_PLANS)).not.toContain('machine enrol');
  });
});
