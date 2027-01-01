/**
 * The on-prem AI sizing rule (PLAN-sma-onprem-ai OP2, discovery 12 sections 2.1 and 2.3, R28, R32). The
 * models below carry the KV parameters read from the GGUF headers of the discovery (2026-12-06).
 */

import { describe, expect, it } from 'vitest';
import {
  checkCustom,
  computeBudgetMiB,
  computeNeedMiB,
  nominalFreeMiB,
  type SizingKv,
  type SizingModel,
  sizeAuto,
} from '../sizing.js';

const pattern = (n: number): boolean[] => Array.from({ length: n }, (_, i) => i % 6 !== 5);
const heads = (n: number, global: number, swa: number): number[] =>
  Array.from({ length: n }, (_, i) => (i % 6 === 5 ? global : swa));

const gemma = (
  over: Partial<SizingKv> & Pick<SizingKv, 'blockCount' | 'headCountKv'>
): SizingKv => ({
  sharedKvLayers: 0,
  keyLength: 512,
  valueLength: 512,
  keyLengthSwa: 256,
  valueLengthSwa: 256,
  slidingWindow: 1024,
  swaPattern: pattern(over.blockCount),
  ...over,
});

const MODELS: SizingModel[] = [
  {
    id: 'gemma-4-e4b',
    rank: 1,
    ctxMax: 131072,
    overheadMiB: 512,
    kv: gemma({ blockCount: 42, sharedKvLayers: 18, headCountKv: 2, slidingWindow: 512 }),
    files: [
      { quant: 'QAT Q4_0', qat: true, bytes: 5154941280 },
      { quant: 'Q8_0', qat: false, bytes: 8031237344 },
    ],
  },
  {
    id: 'gemma-4-12b',
    rank: 2,
    ctxMax: 262144,
    overheadMiB: 512,
    kv: gemma({ blockCount: 48, headCountKv: heads(48, 1, 8) }),
    files: [
      { quant: 'QAT Q4_0', qat: true, bytes: 6975879296 },
      { quant: 'Q6_K', qat: false, bytes: 9790000000 },
      { quant: 'Q8_0', qat: false, bytes: 12669641920 },
    ],
  },
  {
    id: 'gemma-4-26b-a4b',
    rank: 3,
    ctxMax: 262144,
    overheadMiB: 768,
    kv: gemma({ blockCount: 30, headCountKv: heads(30, 2, 8) }),
    files: [
      { quant: 'QAT Q4_0', qat: true, bytes: 14439363584 },
      { quant: 'Q6_K', qat: false, bytes: 23170000000 },
      { quant: 'Q8_0', qat: false, bytes: 26859860992 },
    ],
  },
  {
    id: 'gemma-4-31b',
    rank: 4,
    ctxMax: 262144,
    overheadMiB: 768,
    kv: gemma({ blockCount: 60, headCountKv: heads(60, 4, 16) }),
    files: [
      { quant: 'Q4_K_M', qat: false, bytes: 18320000000 },
      { quant: 'Q5_K_M', qat: false, bytes: 21660000000 },
      { quant: 'Q6_K', qat: false, bytes: 25200000000 },
      { quant: 'Q8_0', qat: false, bytes: 32635676896 },
    ],
  },
];

const row = (gb: number) => {
  const total = gb * 1024;
  return sizeAuto(MODELS, nominalFreeMiB(total), total);
};

const pick = (gb: number) => {
  const r = row(gb);
  if (!r.ok) throw new Error(`no choice at ${gb} GB: ${r.reason}`);
  const c = r.choice;
  return [c.model, c.quant, c.slots, c.ctx / 1024, c.kv];
};

describe('computeBudgetMiB and computeNeedMiB (discovery 12 section 2.1)', () => {
  it('the calibration case: 12B QAT Q4_0, 2 x 64k, f16 KV needs 11041 MiB against a 12 GB budget of 11151 MiB', () => {
    const total = 12288;
    expect(Math.round(computeBudgetMiB(nominalFreeMiB(total), total))).toBe(11151);
    const need = computeNeedMiB(MODELS[1], MODELS[1].files[0], 2, 65536, 'f16');
    expect(Math.round(need)).toBe(11041);
    expect(need).toBeLessThanOrEqual(computeBudgetMiB(nominalFreeMiB(total), total));
  });

  it('the margin is 768 MiB on a small card and 5 percent of total on a large one', () => {
    expect(computeBudgetMiB(10000, 8192)).toBe(10000 - 768);
    expect(computeBudgetMiB(70000, 81920)).toBe(70000 - 0.05 * 81920);
  });

  it('shared-KV layers are not counted (E4B has 24 own-KV layers of 42)', () => {
    const e4b = MODELS[0];
    const full = { ...e4b, kv: { ...e4b.kv, sharedKvLayers: 0 } };
    const f = computeNeedMiB(full, full.files[0], 1, 32768, 'f16');
    const s = computeNeedMiB(e4b, e4b.files[0], 1, 32768, 'f16');
    expect(s).toBeLessThan(f);
  });
});

describe('sizeAuto: one row per nominal VRAM size', () => {
  it.each([
    [8, ['gemma-4-e4b', 'QAT Q4_0', 1, 32, 'f16']],
    [12, ['gemma-4-12b', 'QAT Q4_0', 2, 64, 'f16']],
    [16, ['gemma-4-12b', 'QAT Q4_0', 4, 64, 'f16']],
    [24, ['gemma-4-31b', 'Q4_K_M', 1, 64, 'q8_0']],
    [32, ['gemma-4-31b', 'Q5_K_M', 2, 32, 'f16']],
    [48, ['gemma-4-31b', 'Q4_K_M', 4, 64, 'f16']],
    [80, ['gemma-4-31b', 'Q5_K_M', 8, 64, 'f16']],
  ])('%i GB', (gb, expected) => {
    expect(pick(gb)).toEqual(expected);
  });

  it('the 12 GB row is Gemma 4 12B QAT Q4_0 at 2 x 64k (R28)', () => {
    const r = row(12);
    expect(r.ok && r.choice.slots).toBe(2);
    expect(r.ok && r.choice.ctx).toBe(65536);
    expect(r.ok && r.choice.quant).toBe('QAT Q4_0');
  });

  it('R32: at 24 GB the larger model at its floor beats the 12B model at 8 slots', () => {
    const r = row(24);
    expect(r.ok && r.choice.model).toBe('gemma-4-31b');
    const total = 24 * 1024;
    const b = computeBudgetMiB(nominalFreeMiB(total), total);
    expect(computeNeedMiB(MODELS[1], MODELS[1].files[0], 8, 65536, 'f16')).toBeLessThanOrEqual(b);
  });

  const higherRankedFloorFits = (gb: number, chosen: SizingModel): boolean => {
    const total = gb * 1024;
    const b = computeBudgetMiB(nominalFreeMiB(total), total);
    return MODELS.filter((x) => x.rank > chosen.rank).some((m) =>
      (['f16', 'q8_0'] as const).some((kv) => computeNeedMiB(m, m.files[0], 1, 32768, kv) <= b)
    );
  };

  it.each([8, 12, 16, 24, 32, 48, 80])(
    'the model is never traded down for slots or context at %i GB: no higher-ranked model serves 1 x 32k',
    (gb) => {
      const r = row(gb);
      if (!r.ok) throw new Error('refused');
      const chosen = MODELS.find((m) => m.id === r.choice.model) as SizingModel;
      expect(higherRankedFloorFits(gb, chosen)).toBe(false);
    }
  );

  it('a real card reports less than nominal: the live free memory decides', () => {
    const r = sizeAuto(MODELS, 11000, 12288);
    expect(r.ok && r.choice.model).toBe('gemma-4-12b');
    expect(r.ok && r.choice.ctx).toBe(32768);
  });

  it('refuses below the 1 x 32k floor, naming the need and the budget', () => {
    const r = sizeAuto(MODELS, 4000, 6144);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toMatch(/32k/);
      expect(r.budgetMiB).toBeLessThan(r.floorNeedMiB);
    }
  });

  it('refuses an empty catalog', () => {
    expect(sizeAuto([], 12000, 12288).ok).toBe(false);
  });

  it('never exceeds the model context limit', () => {
    const capped = MODELS.map((m) => ({ ...m, ctxMax: 65536 }));
    const total = 80 * 1024;
    const r = sizeAuto(capped, nominalFreeMiB(total), total);
    expect(r.ok && r.choice.ctx).toBeLessThanOrEqual(65536);
  });

  it('the choice carries its need and budget', () => {
    const r = row(12);
    expect(r.ok && Math.round(r.choice.needMiB)).toBe(11041);
    expect(r.ok && Math.round(r.choice.budgetMiB)).toBe(11151);
  });
});

describe('checkCustom', () => {
  const total = 12 * 1024;
  const free = nominalFreeMiB(total);
  const base = {
    model: 'gemma-4-12b',
    quant: 'QAT Q4_0',
    slots: 2,
    ctx: 65536,
    kv: 'f16' as const,
  };

  it('admits the value the auto rule picked', () => {
    expect(checkCustom(MODELS, free, total, base).ok).toBe(true);
  });

  it('refuses too many slots and names the largest slot count that fits', () => {
    const r = checkCustom(MODELS, free, total, { ...base, slots: 4 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.largest.slots).toBe(2);
      expect(r.reason).toContain('2');
    }
  });

  it('refuses too much context and names the largest context that fits at the asked slots', () => {
    const r = checkCustom(MODELS, free, total, { ...base, ctx: 131072 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.largest.ctx).toBeGreaterThanOrEqual(65536);
      expect(r.largest.ctx).toBeLessThan(131072);
      expect(r.largest.ctx % 1024).toBe(0);
      expect(
        computeNeedMiB(MODELS[1], MODELS[1].files[0], 2, r.largest.ctx, 'f16')
      ).toBeLessThanOrEqual(computeBudgetMiB(free, total));
      expect(
        computeNeedMiB(MODELS[1], MODELS[1].files[0], 2, r.largest.ctx + 1024, 'f16')
      ).toBeGreaterThan(computeBudgetMiB(free, total));
    }
  });

  it('a model that cannot serve one slot at 1k is refused with largest slots 0', () => {
    const r = checkCustom(MODELS, 9000, total, { ...base, model: 'gemma-4-31b', quant: 'Q4_K_M' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.largest.slots).toBe(0);
  });

  it('refuses an unknown model, an unknown quant, and non-positive or over-limit values', () => {
    expect(checkCustom(MODELS, free, total, { ...base, model: 'nope' }).ok).toBe(false);
    expect(checkCustom(MODELS, free, total, { ...base, quant: 'Q1' }).ok).toBe(false);
    expect(checkCustom(MODELS, free, total, { ...base, slots: 0 }).ok).toBe(false);
    expect(checkCustom(MODELS, free, total, { ...base, ctx: 0 }).ok).toBe(false);
    expect(checkCustom(MODELS, free, total, { ...base, ctx: 524288 }).ok).toBe(false);
  });

  it('q8_0 KV lets a larger context fit than f16', () => {
    const f = checkCustom(MODELS, free, total, { ...base, ctx: 98304 });
    const q = checkCustom(MODELS, free, total, { ...base, ctx: 98304, kv: 'q8_0' });
    expect(f.ok).toBe(false);
    expect(q.ok).toBe(true);
  });
});
