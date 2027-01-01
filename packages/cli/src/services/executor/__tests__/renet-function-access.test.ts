import { RENET_FUNCTIONS } from '@rediacc/shared/renet-contract/data/functions.generated';
import { describe, expect, it } from 'vitest';
import { RENET_FUNCTION_ACCESS, renetAccessFor } from '../renet-function-access.js';

/**
 * The functions that may run against whatever renet a machine already has.
 * Changing this list is a deliberate act: a function moved here stops updating
 * the machine's binary; a function moved out starts replacing it.
 */
const EXPECTED_READ_ONLY = [
  'backup_browse',
  'backup_compare',
  'backup_list',
  'backup_verify',
  'ceph_clone_list',
  'ceph_image_info',
  'ceph_image_list',
  'ceph_snapshot_list',
  'container_inspect',
  'container_list',
  'container_logs',
  'container_stats',
  'kube_health',
  'kube_kubeconfig',
  'machine_gpu_list',
  'machine_ping',
  'machine_ssh_test',
  'machine_version',
  'network_used',
  'repository_autostart_list',
  'repository_cat',
  'repository_diff',
  'repository_exact_browse_status',
  'repository_health',
  'repository_info',
  'repository_limits_show',
  'repository_list',
  'repository_listens',
  'repository_log',
  'repository_logs',
  'repository_permission_show',
  'repository_policy_get',
  'repository_status',
  'repository_validate',
  'repository_writes',
].sort((a, b) => Number(a > b) - Number(a < b));

describe('RENET_FUNCTION_ACCESS', () => {
  it('classifies exactly the expected functions as read-only, in both directions', () => {
    const readOnly = Object.entries(RENET_FUNCTION_ACCESS)
      .filter(([, access]) => access === 'read-only')
      .map(([name]) => name)
      .sort((a, b) => Number(a > b) - Number(a < b));
    expect(readOnly).toEqual(EXPECTED_READ_ONLY);
  });

  it('classifies every contract function', () => {
    expect(
      Object.keys(RENET_FUNCTION_ACCESS).sort((a, b) => Number(a > b) - Number(a < b))
    ).toEqual([...RENET_FUNCTIONS].sort((a, b) => Number(a > b) - Number(a < b)));
  });

  it('keeps arbitrary-command functions on the provision side', () => {
    expect(RENET_FUNCTION_ACCESS.container_exec).toBe('provision');
    expect(RENET_FUNCTION_ACCESS.repository_exec).toBe('provision');
  });

  it('brings the current renet to a machine that is asked for copies put aside', () => {
    expect(renetAccessFor('repository_put_aside_list')).toBe('provision');
  });

  it('maps a name outside the contract to read-only', () => {
    expect(renetAccessFor('nope')).toBe('read-only');
    expect(renetAccessFor(undefined)).toBe('read-only');
    expect(renetAccessFor('repository_up')).toBe('provision');
    expect(renetAccessFor('repository_list')).toBe('read-only');
  });

  it.each(['repository_exposure', 'repository_route_hold'])(
    '%s leaves the renet of the machine alone for a look, and for nothing else',
    (name) => {
      expect(renetAccessFor(name, { action: 'status' })).toBe('read-only');
      expect(renetAccessFor(name, { action: 'set' })).toBe('provision');
      expect(renetAccessFor(name)).toBe('provision');
      // Another function with an action of that name keeps its class.
      expect(renetAccessFor('repository_up', { action: 'status' })).toBe('provision');
    }
  );

  it('reads a dry-run converge as read-only and any other converge as provision', () => {
    expect(renetAccessFor('machine_converge_runtime', { dry_run: true })).toBe('read-only');
    expect(renetAccessFor('machine_converge_runtime', { dry_run: false })).toBe('provision');
    expect(renetAccessFor('machine_converge_runtime')).toBe('provision');
    // Only the converge is plan-only under dry_run; another function keeps its class.
    expect(renetAccessFor('repository_prune', { dry_run: true })).toBe('provision');
  });
});
