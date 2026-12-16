/**
 * The machine change result (PLAN-fu-foundation FD16, review finding 42697a9f.1): a step's detail admits only the
 * keys renet emits, each with its one value shape, so a clear repository name has no key to travel under and no
 * value shape to pass as.
 */
import { describe, expect, it } from 'vitest';
import { WK_DATASTORE_PATH } from '../../config/well-known.generated.js';
import { changeResultSchema } from '../change-result.js';

/** The two shapes renet's producers write (private/renet/pkg/changeresult/testdata/*.golden.json). */
const DOCKER = {
  version: 1,
  kind: 'apply',
  runtime: 'docker',
  repo_guid: '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d',
  machine_id: 'a1b2c3d4e5f60718',
  recipe_hash: 'deadbeefcafe0123456789abcdef0123456789abcdef0123456789abcdef0123',
  started_at: 1_765_100_000,
  ended_at: 1_765_100_042,
  outcome: 'rolled_back',
  reason: 'health_check_failed',
  steps: [
    { code: 'fork', outcome: 'ok', commit: '1a2b3c4d5e6f', detail: { bytes: '4096' } },
    {
      code: 'health',
      outcome: 'failed',
      detail: { service_sha256: 'ab68b3a1de4f12c740b0b5be880a7109' },
    },
  ],
};

const KUBE = {
  ...DOCKER,
  runtime: 'kube',
  started_at: 1_765_100_007,
  ended_at: 1_765_100_014,
  reason: 'rollout_not_ready',
  steps: [
    { code: 'fork_namespace', outcome: 'ok', commit: '1a2b3c4d5e6f', detail: { workloads: '3' } },
    { code: 'cronjobs_suspend', outcome: 'ok', detail: { suspended: '2' } },
    {
      code: 'rollout',
      outcome: 'failed',
      detail: { workload_sha256: 'ab68b3a1de4f12c740b0b5be880a7109' },
    },
    { code: 'rollback', outcome: 'rolled_back', commit: '9f8e7d6c5b4a' },
  ],
};

function withDetail(detail: Record<string, string>) {
  return { ...DOCKER, steps: [{ code: 'health', outcome: 'failed', detail }] };
}

describe('changeResultSchema detail', () => {
  it('accepts both renet producer shapes', () => {
    expect(changeResultSchema.safeParse(DOCKER).success).toBe(true);
    expect(changeResultSchema.safeParse(KUBE).success).toBe(true);
  });

  it.each([
    ['repo_path', `${WK_DATASTORE_PATH}/mounts/mail`],
    ['repo_path', 'mail'],
    ['container_image', 'mail'],
    ['repo_label', 'mail'],
    ['note', 'fine'],
  ])('refuses the key %s, which renet never emits', (key, value) => {
    expect(changeResultSchema.safeParse(withDetail({ [key]: value })).success).toBe(false);
  });

  it.each([
    ['service', 'mail'],
    ['workload', 'mail'],
    ['service_sha256', 'mail'],
    ['bytes', 'mail'],
    ['workloads', 'mail'],
    ['recipe_sha256', 'mail'],
  ])('refuses the clear name mail under %s', (key, value) => {
    expect(changeResultSchema.safeParse(withDetail({ [key]: value })).success).toBe(false);
  });

  it('refuses a hash under a number key and a number-looking word under a hash key', () => {
    expect(changeResultSchema.safeParse(withDetail({ bytes: 'deadbeef' })).success).toBe(false);
    expect(changeResultSchema.safeParse(withDetail({ service_sha256: '12' })).success).toBe(false);
  });

  it.each([
    ['service_sha256', 32],
    ['workload_sha256', 32],
    ['recipe_sha256', 64],
  ])('holds %s to exactly %i hex characters', (key, len) => {
    const ok = (n: number) =>
      changeResultSchema.safeParse(withDetail({ [key]: 'a1'.repeat(n).slice(0, n) })).success;
    expect(ok(len)).toBe(true);
    expect(changeResultSchema.safeParse(withDetail({ [key]: 'deadbeef' })).success).toBe(false);
    expect(ok(len - 1)).toBe(false);
    expect(ok(len + 1)).toBe(false);
  });
});
