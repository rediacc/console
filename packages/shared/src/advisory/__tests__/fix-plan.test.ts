import { describe, expect, it } from 'vitest';
import { canonicalize as canonicalBytes } from '../../config-crypto/canonical.js';
import { canonicalize } from '../../incident/canonical.js';
import {
  dataLossSteps,
  type FixPlan,
  fixPlanSchema,
  fixStepDigest,
  planHash,
} from '../fix-plan.js';
import { stepDigest } from '../step-digest.js';

const STEP_VECTOR = 'a11170988aa70a8acd56358c7d4db7f71f72e2336b882dadcc1754c6354509ae';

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

  it('a step digest is the shared stepDigest: SHA-256 of the binary canonical {pathKey, params, positionals} with each value replaced by its value hash', async () => {
    const step = plan.steps[0] as FixPlan['steps'][number];
    const sha = async (b: Uint8Array): Promise<string> =>
      Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)),
        (x) => x.toString(16).padStart(2, '0')
      ).join('');
    const domain = new TextEncoder().encode('rediacc-step-value-v1\0');
    const valueHash = async (v: unknown): Promise<string> => {
      const body = canonicalBytes(v);
      const all = new Uint8Array(domain.length + body.length);
      all.set(domain, 0);
      all.set(body, domain.length);
      return sha(all);
    };
    const hashed = async (
      r: Record<string, unknown> | undefined
    ): Promise<Record<string, string>> => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(r ?? {}))
        if (v !== undefined) out[k] = await valueHash(v);
      return out;
    };
    const bytes = canonicalBytes({
      pathKey: step.pathKey,
      params: await hashed(step.params),
      positionals: await hashed(step.positionals),
    });
    const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
    const expected = Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(await fixStepDigest(step)).toBe(expected);
    expect(await fixStepDigest(step)).toBe(
      await stepDigest({
        pathKey: step.pathKey,
        params: step.params,
        positionals: step.positionals,
      })
    );
    // repo and dataLoss are plan metadata, not part of the step digest: changing them keeps it.
    const other = { ...step, repo: 'other-repo', dataLoss: 'certain' as const };
    expect(await fixStepDigest(other)).toBe(await fixStepDigest(step));
  });

  it('pins the step digest vector the account recipe grants share', async () => {
    // The same vector is pinned in private/account tests/integration/step-digest-equality.test.ts.
    expect(
      await stepDigest({
        pathKey: 'repo up',
        params: { mount: true },
        positionals: { ref: 'mail:fix' },
      })
    ).toBe(STEP_VECTOR);
    // A missing params or positionals digests as an empty record.
    expect(await stepDigest({ pathKey: 'repo up' })).toBe(
      await stepDigest({ pathKey: 'repo up', params: {}, positionals: {} })
    );
    // A positional array is not the record form: the digest differs, so the old shape never matches.
    expect(
      await stepDigest({
        pathKey: 'repo up',
        params: { mount: true },
        positionals: ['mail:fix'] as unknown as Record<string, unknown>,
      })
    ).not.toBe(STEP_VECTOR);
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
