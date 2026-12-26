/** What a call needs: its tools count at a rate of their own, and a call that finds too few credits is told how many, and how many were left. */
import { describe, expect, it, vi } from 'vitest';
import { PRICE_TABLE, worstCaseCredits } from '../../../../packages/shared/src/ai-credits/index.js';
import { funded, ledger, NOW } from './helpers/credit-core.js';
import { request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

/** The credits a call holds. */
const worst = ({ model, bodyBytes, maxTokens }: ReturnType<typeof request>) => {
  const row = PRICE_TABLE.find((r) => r.model === model);
  if (!row) throw new Error(`no price for ${model}`);
  return worstCaseCredits(row, bodyBytes, maxTokens);
};

describe('a call that finds too few credits', () => {
  it('is told what it needed and what the organization has', () => {
    const call = request('r1');
    for (const balance of [1, worst(call) - 1]) {
      expect(funded(balance).reserve(call, NOW, false)).toEqual({
        ok: false,
        code: 'INSUFFICIENT_CREDITS',
        needed: worst(call),
        balance,
      });
    }
    expect(ledger().reserve(call, NOW, false)).toMatchObject({ needed: worst(call), balance: 0 });
  });

  it('is told what is left beside the calls still open, as it saw them', () => {
    const needed = worst(request('r1'));
    const core = funded(needed * 2 - 1);
    expect(core.reserve(request('r1'), NOW, false).ok).toBe(true);
    expect(core.reserve(request('r2'), NOW, false)).toMatchObject({ needed, balance: needed - 1 });
    core.release('r1');
    expect(core.reserve(request('r2'), NOW, false).ok).toBe(true);
  });

  it('is told no number when another reason refuses it', () => {
    const core = funded(1);
    core.setBlocked(true);
    expect(core.reserve(request('r1'), NOW, false)).toEqual({ ok: false, code: 'ORG_BLOCKED' });
  });
});

describe('a call with tools', () => {
  it('holds for its tools at their own rate, and at that of text when the proxy does not say', () => {
    const held = (toolBytes?: number) => {
      const call = { ...request('r1', { bodyBytes: 90_000 }), ...(toolBytes ? { toolBytes } : {}) };
      const answer = funded().reserve(call, NOW, false);
      return answer.ok ? answer.credits : 0;
    };
    expect(held()).toBe(worst(request('r1', { bodyBytes: 90_000 })));
    expect(held(85_000)).toBeGreaterThan(0);
    expect(held(85_000)).toBeLessThan(held());
  });
});
