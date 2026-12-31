/**
 * The two timeout classes (agent/plans/PLAN-detached-jobs.md section 20, with
 * the J0b additions): every renet function is in exactly one of them, so a new
 * function in renet's tier map fails here until someone decides whether it
 * moves data, waits on a health gate or stops an app (24 h), or not (renet's 10-minute default).
 */
import { LICENSE_TIERS } from '@rediacc/shared/renet-contract';
import { describe, expect, it } from 'vitest';
import type { DeleteCall } from '../../../commands/repo-delete-week.js';
import { DELETED_FUNCTIONS } from '../../repo/deleted-contract.js';
import {
  COMMAND_KIND_TIMEOUT_MS,
  DATA_TRANSFER_TIMEOUT_MS,
  DEFAULT_TIMEOUT_FUNCTIONS,
  LONG_TIMEOUT_FUNCTIONS,
  resolveRenetTimeoutMs,
} from '../renet-command.js';

/** The functions in neither class, or in both. Empty means every function is decided once. */
function unclassified(
  functions: readonly string[],
  long: ReadonlySet<string>,
  short: ReadonlySet<string>
): { neither: string[]; both: string[] } {
  return {
    neither: functions.filter((f) => !long.has(f) && !short.has(f)),
    both: functions.filter((f) => long.has(f) && short.has(f)),
  };
}

describe('renet timeout classes', () => {
  // The functions of a week and of a move are in a list of their own until the generated contract has them.
  const functions = [
    ...new Set([...Object.keys(LICENSE_TIERS), ...Object.keys(DELETED_FUNCTIONS)]),
  ];

  it('puts every renet function in exactly one class', () => {
    expect(functions.length).toBeGreaterThan(100);
    expect(unclassified(functions, LONG_TIMEOUT_FUNCTIONS, DEFAULT_TIMEOUT_FUNCTIONS)).toEqual({
      neither: [],
      both: [],
    });
  });

  it('pins the vscode expose/unexpose classes: expose waits on a health gate, unexpose does not', () => {
    expect(LONG_TIMEOUT_FUNCTIONS.has('repository_vscode_expose')).toBe(true);
    expect(DEFAULT_TIMEOUT_FUNCTIONS.has('repository_vscode_expose')).toBe(false);
    expect(DEFAULT_TIMEOUT_FUNCTIONS.has('repository_vscode_unexpose')).toBe(true);
    expect(LONG_TIMEOUT_FUNCTIONS.has('repository_vscode_unexpose')).toBe(false);
  });

  it('names no function renet does not have', () => {
    const stale = [...LONG_TIMEOUT_FUNCTIONS, ...DEFAULT_TIMEOUT_FUNCTIONS].filter(
      (f) => !functions.includes(f)
    );
    expect(stale).toEqual([]);
  });

  it('control: a planted function in neither set fails the coverage check', () => {
    const planted = [...functions, 'repository_teleport'];
    expect(
      unclassified(planted, LONG_TIMEOUT_FUNCTIONS, DEFAULT_TIMEOUT_FUNCTIONS).neither
    ).toEqual(['repository_teleport']);
  });

  it('gives the J0b additions and the health-gated lifecycle the 24 h ceiling', () => {
    for (const fn of [
      'backup_snapshot',
      'repository_up',
      'repository_up_all',
      'repository_fork',
      'repository_expand',
      'repository_trim',
      'repository_docker_prune',
      'machine_converge_runtime',
      'datastore_create',
      'setup',
    ]) {
      expect(resolveRenetTimeoutMs(fn, undefined), fn).toBe(DATA_TRANSFER_TIMEOUT_MS);
    }
  });

  it('leaves a short read on the default, and lets an explicit value win', () => {
    expect(resolveRenetTimeoutMs('repository_list', undefined)).toBeUndefined();
    expect(resolveRenetTimeoutMs('repository_list', 5000)).toBe(5000);
  });

  // The engine's own longest stop, in minutes. The generated contract does not carry it.
  const DOWN = 15; // MaxDownTimeout in renet pkg/rediaccfile/rediaccfile.go, for each Rediaccfile
  const DAEMON_STOP = DOWN + 2; // DockerUnitStopTimeout in renet pkg/daemon/unit_sides.go
  const DAEMON_RESTART = DAEMON_STOP + 3.5; // serviceRestartLimit in renet pkg/daemon/systemd.go

  it.each([
    ['repository_down', DOWN],
    ['repository_down_all', DOWN],
    ['repository_unmount', DOWN + DAEMON_STOP],
    ['repository_delete', DOWN + DAEMON_STOP],
    ['repository_delete_keep', DOWN + DAEMON_STOP],
    ['repository_promote', 2 * (DOWN + DAEMON_STOP)],
    ['repository_merge', DOWN + DAEMON_STOP],
    ['repository_mount', DOWN + DAEMON_RESTART],
    ['daemon_start', DAEMON_RESTART],
    ['daemon_stop', DAEMON_STOP],
    ['daemon_teardown', DAEMON_STOP],
    ['daemon_restart', DAEMON_RESTART],
    ['daemon_setup', DAEMON_RESTART],
    ['machine_uninstall', DAEMON_STOP],
  ])('%s has longer than the engine takes to stop an app', (fn, minutes) => {
    // Without a value the engine takes its own 10 minutes for the whole run.
    expect(resolveRenetTimeoutMs(fn, undefined) ?? 10 * 60_000).toBeGreaterThan(minutes * 60_000);
  });

  it('gives every function that a delete sends the long class', () => {
    // From the type of the call: a new function does not compile here until it is named.
    const sent: Record<DeleteCall['functionName'], true> = {
      repository_delete: true,
      repository_delete_keep: true,
      repository_delete_end: true,
    };
    expect(Object.keys(sent).filter((fn) => !LONG_TIMEOUT_FUNCTIONS.has(fn))).toEqual([]);
  });

  it('gives no function that stops an app less than the six hours of the engine itself', () => {
    const stops = [
      'repository_up',
      'repository_up_all',
      'repository_down',
      'repository_down_all',
      'repository_unmount',
      'repository_delete',
      'repository_delete_keep',
      'repository_promote',
      'repository_merge',
      'repository_mount',
      'repository_resize',
      'repository_migrate',
      'repository_docker_prune',
      'daemon_setup',
      'daemon_start',
      'daemon_stop',
      'daemon_restart',
      'daemon_teardown',
      'machine_converge_runtime',
      'machine_uninstall',
      'backup_snapshot',
    ];
    const shorter = stops.filter(
      (fn) => (resolveRenetTimeoutMs(fn, undefined) ?? 0) < 6 * 3_600_000
    );
    expect(shorter).toEqual([]);
  });

  it('classes the command-kind jobs, with list-all on the default', () => {
    expect(COMMAND_KIND_TIMEOUT_MS.setup).toBe(DATA_TRANSFER_TIMEOUT_MS);
    expect(COMMAND_KIND_TIMEOUT_MS['backup-unit']).toBe(DATA_TRANSFER_TIMEOUT_MS);
    expect(COMMAND_KIND_TIMEOUT_MS['daemons-restart']).toBe(DATA_TRANSFER_TIMEOUT_MS);
    // It waits for each app that a cold backup has stopped, up to half an hour for one.
    expect(COMMAND_KIND_TIMEOUT_MS['backup-cancel']).toBe(DATA_TRANSFER_TIMEOUT_MS);
    expect(COMMAND_KIND_TIMEOUT_MS['list-all']).toBeUndefined();
  });
});
