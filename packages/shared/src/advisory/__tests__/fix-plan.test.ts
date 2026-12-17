import { describe, expect, it } from 'vitest';
import { runStepDigest } from '../../approval/request.js';
import { canonicalize } from '../../incident/canonical.js';
import {
  dataLossSteps,
  type FixPlan,
  fixPlanSchema,
  fixStepDigest,
  hashedPlanHash,
  hashFixPlan,
  planHash,
} from '../fix-plan.js';
import { RawStepValueError } from '../step-digest.js';

const KEY = { configId: 'cfg-1', configKeyVersion: 1, key: new Uint8Array(32).fill(1) };
const OTHER_KEY = { configId: 'cfg-2', configKeyVersion: 1, key: new Uint8Array(32).fill(2) };

const plan: FixPlan = {
  advisoryId: 'RDC-2026-0001',
  revision: 1,
  strategy: 'S3',
  repos: ['shop', 'blog'],
  coverage: 'strategy-repo',
  steps: [
    {
      pathKey: 'repo fork',
      params: { tag: 'fix-rdc-2026-0001', up: true },
      positionals: { ref: 'shop' },
      repo: 'shop',
      dataLoss: 'none',
    },
    {
      pathKey: 'repo promote',
      params: {},
      positionals: { ref: 'shop:fix-rdc-2026-0001' },
      repo: 'shop',
      dataLoss: 'certain',
    },
  ],
};

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('fixPlanSchema and planHash', () => {
  it('parses a plan and refuses unknown fields and strategies', () => {
    expect(fixPlanSchema.safeParse(plan).success).toBe(true);
    expect(fixPlanSchema.safeParse({ ...plan, strategy: 'S9' }).success).toBe(false);
    expect(fixPlanSchema.safeParse({ ...plan, extra: 1 }).success).toBe(false);
    expect(fixPlanSchema.safeParse({ ...plan, steps: [] }).success).toBe(false);
  });

  it('a step digest is the keyed runStepDigest; repo and data loss stay out of it (AP17)', async () => {
    const step = plan.steps[0] as FixPlan['steps'][number];
    expect(await fixStepDigest(step, KEY)).toBe(
      await runStepDigest(
        { pathKey: step.pathKey, params: step.params, positionals: step.positionals },
        KEY
      )
    );
    // Another config's key fingerprints the same step differently.
    expect(await fixStepDigest(step, OTHER_KEY)).not.toBe(await fixStepDigest(step, KEY));
    const other = { ...step, repo: 'other-repo', dataLoss: 'certain' as const };
    expect(await fixStepDigest(other, KEY)).toBe(await fixStepDigest(step, KEY));
  });

  it('the hashed plan the server holds hashes to the plan hash a key holder computes', async () => {
    const hashed = await hashFixPlan(plan, KEY);
    expect(fixPlanSchema.safeParse(hashed).success).toBe(true);
    expect(await hashedPlanHash(hashed)).toBe(await planHash(plan, KEY));
    // No raw value of a non-readable slot reaches the wire: the tag is hashed, the readable ref stays plain.
    expect(JSON.stringify(hashed)).not.toContain('fix-rdc-2026-0001"');
    expect(hashed.steps[0]?.repo).toBe('shop');
    expect(hashed.steps[0]?.keyRef).toEqual({ configId: 'cfg-1', configKeyVersion: 1 });
  });

  it('the server refuses a raw plan, and a plan mixing config keys', async () => {
    await expect(hashedPlanHash(plan)).rejects.toBeInstanceOf(RawStepValueError);
    const a = await hashFixPlan(plan, KEY);
    const b = await hashFixPlan(plan, { ...KEY, configKeyVersion: 2 });
    const mixed = { ...a, steps: [a.steps[0], b.steps[1]] as FixPlan['steps'] };
    await expect(hashedPlanHash(mixed)).rejects.toBeInstanceOf(RawStepValueError);
  });

  it('the plan hash is SHA-256 of canonical {strategy, sorted repos, step digests}', async () => {
    const digests = await Promise.all(plan.steps.map((s) => fixStepDigest(s, KEY)));
    const expected = await sha256Hex(
      canonicalize({ strategy: 'S3', repos: ['blog', 'shop'], steps: digests })
    );
    expect(await planHash(plan, KEY)).toBe(expected);
    expect(await planHash(plan, KEY)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ignores repo order and duplicates but not step order, params or strategy', async () => {
    const h = await planHash(plan, KEY);
    expect(await planHash({ ...plan, repos: ['blog', 'shop', 'blog'] }, KEY)).toBe(h);
    expect(await planHash({ ...plan, steps: [...plan.steps].reverse() }, KEY)).not.toBe(h);
    expect(await planHash({ ...plan, strategy: 'S3a' }, KEY)).not.toBe(h);
    const changed = plan.steps.map((s, i) =>
      i === 0 ? { ...s, params: { ...s.params, tag: 'other' } } : s
    );
    expect(await planHash({ ...plan, steps: changed }, KEY)).not.toBe(h);
    const reorderedParams = plan.steps.map((s, i) =>
      i === 0 ? { ...s, params: { up: true, tag: 'fix-rdc-2026-0001' } } : s
    );
    expect(await planHash({ ...plan, steps: reorderedParams }, KEY)).toBe(h);
  });

  it('lists the data-loss steps no approval covers in advance', () => {
    expect(dataLossSteps(plan).map((s) => s.pathKey)).toEqual(['repo promote']);
  });
});
