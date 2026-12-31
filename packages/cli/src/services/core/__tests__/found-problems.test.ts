/**
 * What a command that only looks says with its exit code. The answer of machine health with exit code 2 once read
 * `INVALID_ARGUMENTS`, as if the command had been typed wrongly. The table holds every such command with its exit codes, its name for
 * the ending and the field its message points to; the last block finds a new place that sets an exit code and is not in a list here.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  runContainerHealthCheck,
  runServiceStabilityCheck,
} from '../../../commands/machine/status-checks.js';
import { renderRepoHealthFailure, renderRepoHealthReport } from '../../../commands/repo-health.js';
import { renderBackupScheduleStatus } from '../../backup/backup-schedule-status-view.js';
import { shouldHint } from '../../feedback/hint.js';
import * as say from '../found-problems.js';
import { outputService } from '../output.js';
import { setCurrentOutputFormat } from '../output-format.js';
import {
  createOutputState,
  currentExitCode,
  runInRequestContext,
  setExitCode,
} from '../request-context.js';

type Row = Record<string, unknown>;
const byText = (a: string, b: string): number => a.localeCompare(b);
interface Envelope {
  success: boolean;
  data: unknown;
  errors:
    | { code: string; message: string; retryable: boolean; exitCode: number; next?: unknown }[]
    | null;
  warnings?: string[];
}

/** Run `body` as one JSON command and answer its envelope, its exit code and the name it gave its ending. */
async function run(body: () => void) {
  setCurrentOutputFormat('json');
  const ctx = {
    output: createOutputState(),
    stdout: [] as (string | Uint8Array)[],
    stderr: [] as string[],
  };
  const seen: { exitCode?: number; code?: string } = {};
  await runInRequestContext(ctx, () => {
    outputService.setCommandContext('test cmd', Date.now());
    body();
    seen.exitCode = currentExitCode();
    seen.code = outputService.recordedCode(seen.exitCode ?? 0);
    return Promise.resolve();
  });
  const text = ctx.stdout.join('');
  return { ...seen, envelope: text === '' ? undefined : (JSON.parse(text) as Envelope) };
}

afterEach(() => {
  setCurrentOutputFormat('table');
  vi.unstubAllEnvs();
  process.exitCode = undefined;
});

const FOUND = 'PROBLEMS_FOUND';
const UNREAD = 'NOT_CHECKED';
const error = (code: string) => ({ code, severity: 'error' as const });
const warning = (code: string) => ({ code, severity: 'warning' as const });
const NO_PROBLEM: say.BackupStatusProblems = {
  ...{ unreadUnits: false, unreadTimers: false, notScheduled: false },
  ...{ missed: false, stopped: false, leftOut: false },
};

/** command, what happened, the call, its exit code, the name, and the fields that the message points to. */
const TABLE: [string, string, () => void, number, string, string[]][] = [
  [
    'machine health',
    'errors',
    () => say.sayMachineHealth(2, [warning('renet.binary.replaced'), error('repo.interrupted')]),
    2,
    FOUND,
    ['findings'],
  ],
  [
    'machine health',
    'warnings',
    () => say.sayMachineHealth(1, [warning('container.ended')]),
    1,
    FOUND,
    ['findings'],
  ],
  [
    'machine health',
    'a critical finding',
    () => say.sayMachineHealth(3, [error('storage.smart.failing')]),
    3,
    FOUND,
    ['findings'],
  ],
  [
    'machine health',
    'no listing',
    () => say.sayMachineHealth(2, [error('machine.status.unavailable')]),
    2,
    UNREAD,
    ['findings'],
  ],
  [
    'machine health',
    'both',
    () => say.sayMachineHealth(2, [error('repo.interrupted'), warning('transfer.unreadable')]),
    2,
    UNREAD,
    ['findings'],
  ],
  [
    'machine health',
    'a note about something unread beside a warning',
    () =>
      say.sayMachineHealth(1, [
        warning('container.ended'),
        { code: 'transfer.unreadable', severity: 'info' },
      ]),
    1,
    FOUND,
    ['findings'],
  ],
  [
    'machine repair',
    'health still finds something',
    () => say.sayMachineRepair(2, [{ result: 'ok' }], [error('repo.interrupted')]),
    2,
    FOUND,
    ['findings'],
  ],
  [
    'machine repair',
    'health could not look afterwards',
    () => say.sayMachineRepair(2, [{ result: 'ok' }], [error('repo.health.failed')]),
    2,
    UNREAD,
    ['findings'],
  ],
  ['repo health', 'an error', () => say.sayRepoHealth(2), 2, FOUND, ['findings']],
  ['repo health', 'a warning', () => say.sayRepoHealth(1), 1, FOUND, ['findings']],
  ['repo health', 'not run', () => say.sayRepoHealthNotRun(2), 2, UNREAD, ['detail']],
  [
    'repo repair',
    'health still finds something',
    () => say.sayRepoRepair(1, { failed: 0, after: { level: 'warning' } }),
    1,
    FOUND,
    ['after'],
  ],
  ['repo repair', 'nothing ran', () => say.sayRepoRepair(2, { failed: 0 }), 2, FOUND, ['before']],
  [
    'backup status',
    'missed',
    () => say.sayBackupStatus(1, { ...NO_PROBLEM, missed: true }),
    1,
    FOUND,
    ['missed'],
  ],
  [
    'backup status',
    'stopped and left out',
    () => say.sayBackupStatus(1, { ...NO_PROBLEM, stopped: true, leftOut: true }),
    1,
    FOUND,
    ['stopped', 'warnings'],
  ],
  [
    'backup status',
    'both',
    () => say.sayBackupStatus(2, { ...NO_PROBLEM, missed: true, unreadUnits: true }),
    2,
    UNREAD,
    ['status'],
  ],
  [
    'backup status',
    'timers unread',
    () => say.sayBackupStatus(2, { ...NO_PROBLEM, unreadTimers: true }),
    2,
    UNREAD,
    ['warnings'],
  ],
  ['backup status', 'no strategy', () => say.sayNoStrategy('m1'), 1, FOUND, ['m1']],
  [
    'machine status --health-check',
    'unhealthy',
    () => say.sayContainerHealth(1, true),
    2,
    FOUND,
    ['data'],
  ],
  [
    'machine status --health-check',
    'one is unhealthy, another not known',
    () => say.sayContainerHealth(1, false),
    2,
    UNREAD,
    ['data'],
  ],
  [
    'machine status --stability-check',
    'unstable',
    () => say.sayUnstableServices(1),
    2,
    FOUND,
    ['data'],
  ],
  ['machine status --strict', 'drift', () => say.sayHealthDrift(1), 2, FOUND, ['health_drift']],
  [
    'backup check',
    'another size',
    () => say.sayBackupCheck({ status: 'failed', repo: 'shop' }, true),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'backup check',
    'not read back',
    () => say.sayBackupCheck({ status: 'failed', repo: 'shop' }, false),
    1,
    UNREAD,
    ['reason'],
  ],
  [
    'backup check',
    'no index',
    () => say.sayBackupCheck({ status: 'no-index', repo: 'shop' }, false),
    1,
    UNREAD,
    ['toc-key sync shop', 'backup snapshot shop'],
  ],
  [
    'backup verify --restore-test',
    'a copy that differs',
    () => say.sayRestoreTest({ status: 'failed', compare: { status: 'different' } }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'backup verify --restore-test',
    'a refused passphrase',
    () => say.sayRestoreTest({ status: 'failed', passphraseCheck: 'refused' }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'backup verify --restore-test',
    'a bad mark on the server',
    () =>
      say.sayRestoreTest({
        status: 'failed',
        compare: { status: 'identical' },
        verificationState: 'failed',
      }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'backup verify --restore-test',
    'not compared',
    () => say.sayRestoreTest({ status: 'failed', compare: { status: 'failed' } }),
    1,
    UNREAD,
    ['reason'],
  ],
  [
    'backup verify --store',
    'missing and corrupt',
    () => say.sayStoreVerify({ checked: 3, missing: ['a'], corrupt: ['b'] }),
    1,
    FOUND,
    ['missing', 'corrupt'],
  ],
  [
    'backup verify --store',
    'nothing there',
    () => say.sayStoreVerify({ checked: 0, missing: [], corrupt: [] }),
    1,
    FOUND,
    ['checked'],
  ],
  [
    'backup reconcile --check',
    'drift',
    () => say.sayReconcileCheck(true, false),
    1,
    FOUND,
    ['lineages', 'driftBytes'],
  ],
  [
    'backup reconcile --check',
    'both',
    () => say.sayReconcileCheck(true, true),
    1,
    UNREAD,
    ['skipped'],
  ],
  [
    'forensics verify --report',
    'another content',
    () => say.sayReportVerify({ valid: false, reason: 'hash' }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'forensics verify --report',
    'a bad signature',
    () => say.sayReportVerify({ valid: false, reason: 'signature' }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'forensics verify --report',
    'no report',
    () => say.sayReportVerify({ valid: false, reason: 'unreadable' }),
    1,
    UNREAD,
    ['reason'],
  ],
  [
    'forensics verify --report',
    'another key',
    () => say.sayReportVerify({ valid: false, reason: 'key' }),
    1,
    FOUND,
    ['reason'],
  ],
  [
    'forensics verify --dir',
    'an edit',
    () => say.sayEvidenceVerify({ clean: false, gaps: [], edits: [{}] }),
    1,
    FOUND,
    ['edits'],
  ],
  ['server status', 'no 200', () => say.sayServerStatus(503), 1, FOUND, ['health']],
];

describe('a command that looks says what it found', () => {
  it.each(TABLE)('%s, %s', async (_command, _what, call, exitCode, code, fields) => {
    const { envelope } = await run(() => {
      call();
      outputService.print({}, 'json');
    });
    expect(envelope?.success).toBe(false);
    expect(envelope?.errors).toHaveLength(1);
    expect(envelope?.errors?.[0]).toMatchObject({ code, exitCode, retryable: false });
    const message = envelope?.errors?.[0].message ?? '';
    for (const field of fields) expect(message).toContain(field);
    expect(message).not.toMatch(/problems\.|\{\{|INVALID_ARGUMENTS/);
  });

  it('says nothing and exits 0 when all is well', async () => {
    const { exitCode } = await run(() => {
      say.sayMachineHealth(0, []);
      say.sayMachineRepair(0, [], []);
      say.sayRepoHealth(0);
      say.sayRepoRepair(0, { failed: 0 });
      say.sayBackupStatus(0, NO_PROBLEM);
      say.sayContainerHealth(0, true);
      say.sayUnstableServices(0);
      say.sayHealthDrift(0);
      say.sayBackupCheck({ status: 'proven', repo: 'shop' }, true);
      say.sayRestoreTest({ status: 'proven', verificationState: 'proven' });
      say.sayStoreVerify({ checked: 1, missing: [], corrupt: [] });
      say.sayReconcileCheck(false, false);
      say.sayReportVerify({ valid: true });
      say.sayEvidenceVerify({ clean: true, gaps: [], edits: [] });
      say.sayServerStatus(200);
    });
    expect(exitCode).toBeUndefined();
  });

  it.each([
    [
      'machine',
      () => say.sayMachineRepair(2, [{ result: 'failed' }], [error('repo.interrupted')]),
      'actions',
    ],
    ['repo', () => say.sayRepoRepair(2, { failed: 1, after: { level: 'error' } }), 'files'],
  ])('a repair of a %s that failed is a failure with its own name', async (_what, call, field) => {
    const { envelope } = await run(() => {
      call();
      outputService.print({}, 'json');
    });
    expect(envelope?.errors?.[0]).toMatchObject({ code: 'REPAIR_FAILED', exitCode: 2 });
    expect(envelope?.errors?.[0].message).toContain(field);
  });
});

describe('the field that the message names is in the answer', () => {
  const list = (part: Row) => part as unknown as ListResult;
  const same = (guid: string) => guid;

  it('repo health, with findings and without a run', async () => {
    const found = await run(() => {
      renderRepoHealthReport(
        { level: 'error', state: 'running', files: [] } as never,
        'shop',
        'json'
      );
    });
    expect(found.envelope?.data).toMatchObject({ findings: [{ code: 'repo.health.error' }] });
    expect(found.envelope?.errors?.[0].code).toBe(FOUND);
    const unread = await run(() => {
      renderRepoHealthFailure('no answer', 'shop', 'json');
    });
    expect(unread.envelope?.data).toMatchObject({ detail: 'no answer' });
    expect(unread.envelope?.errors?.[0]).toMatchObject({ code: UNREAD, exitCode: 2 });
  });

  it('machine status --health-check and --stability-check list what they found', async () => {
    const containers = [{ name: 'web', repository: 'g', health: { status: 'unhealthy' } }];
    const one = await run(() =>
      runContainerHealthCheck(list({ containers: { containers } }), 'json', same)
    );
    expect(one.envelope?.data).toHaveLength(1);
    expect(one.envelope?.errors?.[0]).toMatchObject({ code: FOUND, exitCode: 2 });
    const both = await run(() =>
      runContainerHealthCheck(
        list({ containers: { containers }, repositories: [{ name: 'g', look_error: 'cut' }] }),
        'json',
        same
      )
    );
    expect(both.envelope?.data).toHaveLength(1);
    expect(both.envelope?.errors?.[0]).toMatchObject({ code: UNREAD, exitCode: 2 });
    const services = [{ name: 's', repository: 'g', active_state: 'failed', restart_count: 0 }];
    const two = await run(() =>
      runServiceStabilityCheck(list({ services: { services } }), 'json', same)
    );
    expect(two.envelope?.data).toHaveLength(1);
    expect(two.envelope?.errors?.[0]).toMatchObject({ code: FOUND, exitCode: 2 });
  });

  it('backup status whose units could not be read', async () => {
    const unit = {
      unitName: 'rediacc-backup-nightly',
      strategyName: 'nightly',
      schedule: '0 3 * * *',
    };
    const { envelope, exitCode } = await run(() => {
      renderBackupScheduleStatus('m1', [unit], '');
    });
    expect(exitCode).toBe(2);
    expect(envelope?.data).toMatchObject([{ status: 'unreadable' }]);
    expect(envelope?.errors?.[0]).toMatchObject({ code: UNREAD, exitCode: 2 });
    expect(envelope?.errors?.[0].message).toContain('status');
  });
});

describe('the hint to report a failure', () => {
  const hinted = (exitCode: number, code?: string) => {
    vi.stubEnv('REDIACC_FEEDBACK_HINT', '1');
    return shouldHint({ argv: ['machine', 'health', 'm1'], exitCode, code });
  };

  it('stays away from a finding, and comes when a command could not look', () => {
    expect(hinted(1, FOUND)).toBe(false);
    expect(hinted(2, FOUND)).toBe(false);
    expect(hinted(1, UNREAD)).toBe(true);
    expect(hinted(2, UNREAD)).toBe(true);
    expect(hinted(2, 'REPAIR_FAILED')).toBe(true);
    // Without a name the exit code decides, as before.
    expect(hinted(1)).toBe(true);
    expect(hinted(2)).toBe(false);
  });

  it('gets the name of this ending only', async () => {
    const { code } = await run(() => {
      outputService.found(1, 'x');
      setExitCode(6);
    });
    expect(code).toBeUndefined();
  });
});

const SRC = path.resolve(import.meta.dirname, '..', '..', '..');

/** Who says that something was found, by file. */
const SPEAKERS: Record<string, string[]> = {
  'commands/machine/health.ts': ['sayMachineHealth'],
  'commands/machine/repair.ts': ['sayMachineRepair'],
  'commands/machine/status.ts': ['sayHealthDrift'],
  'commands/machine/status-checks.ts': ['sayContainerHealth', 'sayUnstableServices'],
  'commands/repo-health.ts': ['sayRepoHealth', 'sayRepoHealthNotRun'],
  'commands/repo-repair.ts': ['sayRepoRepair'],
  'commands/backup-check.ts': ['sayBackupCheck'],
  'commands/backup-reconcile.ts': ['sayReconcileCheck'],
  'commands/backup-restore-test.ts': ['sayRestoreTest'],
  'commands/backup-storage.ts': ['sayStoreVerify'],
  'commands/forensics.ts': ['sayEvidenceVerify', 'sayReportVerify'],
  'commands/server.ts': ['sayServerStatus'],
  'services/backup/backup-schedule-status-view.ts': ['sayBackupStatus', 'sayNoStrategy'],
};

const PART = 'it does work, and a part of it was not done';
const REFUSED = 'it refuses or cannot go on';
const PASSED_ON = 'it passes on the exit code of a job or of another program';
const PARTLY_READ = 'it gathers, and a part could not be read; the answer names it';

/** Every other place that sets an exit code of its own: how many, and why it is no finding. */
const NO_FINDING: Record<string, [number, string]> = {
  'commands/advisory.ts': [2, PARTLY_READ],
  'commands/backup-check.ts': [1, 'its own working folder could not be removed'],
  'commands/backup-churn.ts': [2, PART],
  'commands/backup-image.ts': [2, PASSED_ON],
  'commands/backup-repair.ts': [1, PART],
  'commands/backup-restore-path.ts': [1, REFUSED],
  'commands/backup-restore-test.ts': [1, 'its own copy could not be removed'],
  'commands/backup-storage-snapshot.ts': [
    1,
    'the storage has no room for it, as the machine says with this code',
  ],
  'commands/backup-storage.ts': [
    1,
    'the snapshot has no stored listing, as the machine says with this code',
  ],
  'commands/backup-toc-key.ts': [1, PART],
  'commands/config-reconcile.ts': [1, REFUSED],
  'commands/datastore.ts': [2, PART],
  'commands/forensics.ts': [1, PASSED_ON],
  'commands/incident.ts': [2, PART],
  'commands/job.ts': [2, PASSED_ON],
  'commands/machine/prune-push-bases.ts': [1, PART],
  'commands/machine/prune.ts': [2, PART],
  'commands/machine/register.ts': [1, PASSED_ON],
  'commands/machine/restart-services.ts': [3, PART],
  'commands/ops/down.ts': [1, PASSED_ON],
  'commands/ops/setup.ts': [4, PASSED_ON],
  'commands/ops/ssh.ts': [2, PASSED_ON],
  'commands/ops/up.ts': [1, PASSED_ON],
  'commands/preview.ts': [1, PART],
  'commands/repo-backup.ts': [2, REFUSED],
  'commands/repo-batch-utils.ts': [1, PASSED_ON],
  'commands/repo-canary.ts': [1, 'nothing of the canary was found, so it is not removed'],
  'commands/repo-cat.ts': [1, REFUSED],
  'commands/repo-container.ts': [1, PASSED_ON],
  'commands/repo-create-delete.ts': [2, PART],
  'commands/repo-deleted.ts': [1, PARTLY_READ],
  'commands/repo-down-pushed.ts': [1, PASSED_ON],
  'commands/repo-job-outcome.ts': [1, PART],
  'commands/repo-maintenance.ts': [
    2,
    'a part was not looked at, and fsck prints its drift as text',
  ],
  'commands/repo-promote.ts': [1, PASSED_ON],
  'commands/repo-prune.ts': [1, REFUSED],
  'commands/repo-repair.ts': [1, 'a wrong ref'],
  'commands/repo-sync-display.ts': [1, PART],
  'commands/repo-up-all-result.ts': [2, PART],
  'commands/shortcuts.ts': [1, PASSED_ON],
  'commands/stack.ts': [1, PARTLY_READ],
  'commands/subscription-output.ts': [1, PART],
  'commands/subscription-retire.ts': [1, PART],
  'commands/update.ts': [1, REFUSED],
  'commands/vscode-expose.ts': [2, REFUSED],
  'services/core/output.ts': [1, 'the ways to say it'],
  'services/jobs/step-guards.ts': [1, REFUSED],
  'services/jobs/step-output.ts': [1, REFUSED],
  'services/jobs/steps.ts': [1, REFUSED],
  'services/tofu/provision.ts': [1, PART],
  'utils/local-execution-failures.ts': [3, PASSED_ON],
  'utils/repo-executor.ts': [1, PASSED_ON],
};

/** An exit code with a name, or the one of a job that goes on, says itself what it is. */
const NAMED = /setExitCode\((?:code|EXIT_CODES\.\w+)\)|function setExitCode/;
const isComment = (line: string) => /^\s*(?:\*|\/\/)/.test(line);
const placesIn = (text: string): number =>
  text
    .split('\n')
    .filter((line) => line.includes('setExitCode(') && !isComment(line) && !NAMED.test(line))
    .length;

const SOURCES = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && !f.includes('__tests__'))
  .map((f): [string, string] => [
    f.split(path.sep).join('/'),
    readFileSync(path.join(SRC, f), 'utf8'),
  ]);

describe('no exit code for a finding goes without its name', () => {
  it('every place that sets one is in the list, with its reason', () => {
    const places = SOURCES.map(([file, text]): [string, number] => [file, placesIn(text)]);
    expect(Object.fromEntries(places.filter(([, count]) => count > 0))).toEqual(
      Object.fromEntries(Object.entries(NO_FINDING).map(([file, [count]]) => [file, count]))
    );
  });

  it('every command of the table says it through its own function', () => {
    const speakers = SOURCES.filter(([file]) => file !== 'services/core/found-problems.ts').flatMap(
      ([file, text]): [string, string[]][] => {
        const names = Object.keys(say).filter((name) => text.includes(`${name}(`));
        return names.length > 0 ? [[file, names.sort(byText)]] : [];
      }
    );
    expect(Object.fromEntries(speakers)).toEqual(SPEAKERS);
    expect(Object.values(SPEAKERS).flat().sort(byText)).toEqual(Object.keys(say).sort(byText));
  });

  it('control: a new place is seen, and a comment or a named code is not', () => {
    expect(placesIn('  if (bad) setExitCode(1);\n  setExitCode(report.exitCode);')).toBe(2);
    expect(placesIn(' * setExitCode(1)\n setExitCode(code);\n setExitCode(EXIT_CODES.BUSY);')).toBe(
      0
    );
  });
});
