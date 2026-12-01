import { describe, expect, it } from 'vitest';
import { canonicalize } from '../../incident/canonical.js';
import {
  dataLossSteps,
  type FixPlan,
  fixPlanSchema,
  fixStepDigest,
  planHash,
} from '../fix-plan.js';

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

  it('a step digest equals the recipe-grant form: SHA-256 of canonical {pathKey, params, positionals}', async () => {
    const step = plan.steps[0] as FixPlan['steps'][number];
    const expected = await sha256Hex(
      canonicalize({ pathKey: step.pathKey, params: step.params, positionals: step.positionals })
    );
    expect(await fixStepDigest(step)).toBe(expected);
    // repo and dataLoss are plan metadata, not part of the step digest: changing them keeps it.
    const other = { ...step, repo: 'other-repo', dataLoss: 'certain' as const };
    expect(await fixStepDigest(other)).toBe(await fixStepDigest(step));
  });

  it('the plan hash is SHA-256 of canonical {strategy, sorted repos, step digests}', async () => {
    const digests = await Promise.all(plan.steps.map((s) => fixStepDigest(s)));
    const expected = await sha256Hex(
      canonicalize({ strategy: 'S3', repos: ['blog', 'shop'], steps: digests })
    );
    expect(await planHash(plan)).toBe(expected);
    expect(await planHash(plan)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ignores repo order and duplicates but not step order, params or strategy', async () => {
    const h = await planHash(plan);
    expect(await planHash({ ...plan, repos: ['blog', 'shop', 'blog'] })).toBe(h);
    expect(await planHash({ ...plan, steps: [...plan.steps].reverse() })).not.toBe(h);
    expect(await planHash({ ...plan, strategy: 'S3a' })).not.toBe(h);
    const changed = plan.steps.map((s, i) =>
      i === 0 ? { ...s, params: { ...s.params, tag: 'other' } } : s
    );
    expect(await planHash({ ...plan, steps: changed })).not.toBe(h);
    const reorderedParams = plan.steps.map((s, i) =>
      i === 0 ? { ...s, params: { up: true, tag: 'fix-rdc-2026-0001' } } : s
    );
    expect(await planHash({ ...plan, steps: reorderedParams })).toBe(h);
  });

  it('lists the data-loss steps no approval covers in advance', () => {
    expect(dataLossSteps(plan).map((s) => s.pathKey)).toEqual(['repo promote']);
  });
});
