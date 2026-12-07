/**
 * The on-prem AI sizing rule (PLAN-sma-onprem-ai OP2; discovery 12 sections 2.1 and 2.3; R28, R32).
 *
 * A pure function from the catalog's model entries, the GPU's free and total VRAM to the chat model, its
 * quant, the number of slots, the context per slot and the KV type, or to a refusal that names the numbers.
 * All memory is MiB. No I/O, no clock, no GPU access: the caller supplies the probe values.
 *
 *   budget = free_idle - M                     M = max(768 MiB, 5% of total)
 *   need   = W + S * (C * g + cellsSwa(C) * s) + O + E
 *
 * `W` is the file size of the quant, `S` the slots, `C` the context per slot, `g` and `s` the KV bytes per
 * token over the own-KV global and sliding-window layers, `O` the model's overhead, `E` the embedding server.
 */

const MIB = 1024 * 1024;

/** Bytes per KV element (llama.cpp block layouts). */
const KV_BYTES = { f16: 2, q8_0: 34 / 32 } as const;

export type KvType = keyof typeof KV_BYTES;

/** The GGUF header's KV parameters (discovery 12 section 2.2). */
export interface SizingKv {
  blockCount: number;
  /** Layers that reuse an earlier layer's KV: the last `sharedKvLayers` layers own none. */
  sharedKvLayers: number;
  /** One value for every layer, or one per layer. */
  headCountKv: number | number[];
  keyLength: number;
  valueLength: number;
  keyLengthSwa: number;
  valueLengthSwa: number;
  /** Sliding-window size; 0 or absent means no sliding-window layers. */
  slidingWindow?: number;
  /** Per layer, true for a sliding-window layer. */
  swaPattern?: boolean[];
}

export interface SizingFile {
  quant: string;
  /** A quantization-aware-trained file: its quant is never upgraded. */
  qat: boolean;
  bytes: number;
}

export interface SizingModel {
  id: string;
  /** Higher is preferred: the largest model that fits wins (R32). */
  rank: number;
  ctxMax: number;
  overheadMiB: number;
  kv: SizingKv;
  /** The first file is the base quant; later files are the upgrades, smallest first. */
  files: SizingFile[];
}

export interface SizingChoice {
  model: string;
  quant: string;
  slots: number;
  ctx: number;
  kv: KvType;
  needMiB: number;
  budgetMiB: number;
}

export interface SizingOptions {
  /** The embedding server's VRAM, 0 when it runs on the CPU. Measured for bge-m3 Q8_0: 868 MiB. */
  embedMiB?: number;
  /** llama.cpp's micro-batch size, which pads the sliding-window cache. */
  ubatch?: number;
}

export const FLOOR_SLOTS = 1;
export const FLOOR_CTX = 32768;
export const TARGET_SLOTS = 2;
export const TARGET_CTX = 65536;
export const MAX_SLOTS = 8;
export const MAX_CTX = 131072;
const DEFAULT_EMBED_MIB = 868;
const DEFAULT_UBATCH = 512;
const CTX_STEP = 1024;

/** What a card of `totalMiB` nominally has free and idle: the driver keeps max(356 MiB, 3%). */
export function nominalFreeMiB(totalMiB: number): number {
  return totalMiB - Math.max(356, 0.03 * totalMiB);
}

/** The budget the chat server may use: free VRAM with nothing of ours loaded, less the safety margin. */
export function computeBudgetMiB(freeIdleMiB: number, totalMiB: number): number {
  return freeIdleMiB - Math.max(768, 0.05 * totalMiB);
}

function kvBytesPerToken(kv: SizingKv, type: KvType): { global: number; swa: number } {
  const b = KV_BYTES[type];
  const own = kv.blockCount - kv.sharedKvLayers;
  let global = 0;
  let swa = 0;
  for (let il = 0; il < own; il++) {
    const heads = Array.isArray(kv.headCountKv) ? (kv.headCountKv[il] ?? 0) : kv.headCountKv;
    if (kv.slidingWindow && kv.swaPattern?.[il])
      swa += heads * (kv.keyLengthSwa + kv.valueLengthSwa) * b;
    else global += heads * (kv.keyLength + kv.valueLength) * b;
  }
  return { global, swa };
}

function swaCells(kv: SizingKv, ctx: number, ubatch: number): number {
  if (!kv.slidingWindow) return 0;
  const cells = Math.min(ctx, kv.slidingWindow + ubatch);
  return Math.ceil(cells / 256) * 256;
}

/** `need` in MiB for one model file, slot count, context per slot and KV type. */
export function computeNeedMiB(
  model: SizingModel,
  file: SizingFile,
  slots: number,
  ctx: number,
  kvType: KvType,
  options: SizingOptions = {}
): number {
  const { global, swa } = kvBytesPerToken(model.kv, kvType);
  const ubatch = options.ubatch ?? DEFAULT_UBATCH;
  const perSlot = (ctx * global + swaCells(model.kv, ctx, ubatch) * swa) / MIB;
  return (
    file.bytes / MIB + slots * perSlot + model.overheadMiB + (options.embedMiB ?? DEFAULT_EMBED_MIB)
  );
}

export type SizingResult =
  | { ok: true; choice: SizingChoice }
  | { ok: false; reason: string; budgetMiB: number; floorNeedMiB: number };

interface Shape {
  file: SizingFile;
  slots: number;
  ctx: number;
}

/** Grows one model from its 1 x 32k floor through the steps of the rule, each as far as the budget allows. */
function growShape(model: SizingModel, kv: KvType, budget: number, options: SizingOptions): Shape {
  const fits = (file: SizingFile, s: number, c: number): boolean =>
    computeNeedMiB(model, file, s, c, kv, options) <= budget;
  const ctxCap = Math.min(MAX_CTX, model.ctxMax);
  const growCtx = (st: Shape, limit: number): void => {
    while (st.ctx * 2 <= limit && fits(st.file, st.slots, st.ctx * 2)) st.ctx *= 2;
  };
  const st: Shape = { file: model.files[0], slots: FLOOR_SLOTS, ctx: FLOOR_CTX };

  if (fits(st.file, TARGET_SLOTS, st.ctx)) st.slots = TARGET_SLOTS;
  growCtx(st, Math.min(TARGET_CTX, ctxCap));
  while (st.slots < MAX_SLOTS && fits(st.file, st.slots + 1, st.ctx)) st.slots++;
  if (!st.file.qat) {
    const upgrade = model.files
      .slice(1)
      .reverse()
      .find((alt) => fits(alt, st.slots, st.ctx));
    if (upgrade) st.file = upgrade;
  }
  growCtx(st, ctxCap);
  return st;
}

/**
 * The auto rule (R32). The highest-ranked model whose base quant serves the floor of 1 slot x 32k (f16 KV
 * first, then q8_0) is fixed first and never traded down. Then, in order: slots to 2 at that context,
 * context per slot to 64k, slots to 8, the quant for a non-QAT base, context per slot to 128k.
 */
export function sizeAuto(
  models: readonly SizingModel[],
  freeIdleMiB: number,
  totalMiB: number,
  options: SizingOptions = {}
): SizingResult {
  const budget = computeBudgetMiB(freeIdleMiB, totalMiB);
  const ranked = models.filter((m) => m.files.length > 0).sort((a, b) => b.rank - a.rank);
  let smallestFloor = Number.POSITIVE_INFINITY;

  for (const model of ranked) {
    for (const kv of ['f16', 'q8_0'] as const) {
      const floor = computeNeedMiB(model, model.files[0], FLOOR_SLOTS, FLOOR_CTX, kv, options);
      smallestFloor = Math.min(smallestFloor, floor);
      if (floor > budget) continue;
      const st = growShape(model, kv, budget, options);
      const needMiB = computeNeedMiB(model, st.file, st.slots, st.ctx, kv, options);
      return {
        ok: true,
        choice: {
          model: model.id,
          quant: st.file.quant,
          slots: st.slots,
          ctx: st.ctx,
          kv,
          needMiB,
          budgetMiB: budget,
        },
      };
    }
  }

  if (!Number.isFinite(smallestFloor)) {
    return { ok: false, budgetMiB: budget, floorNeedMiB: 0, reason: 'the catalog holds no model' };
  }
  const need = Math.ceil(smallestFloor);
  return {
    ok: false,
    budgetMiB: budget,
    floorNeedMiB: need,
    reason: `no catalog model serves 1 slot at 32k: the smallest needs ${need} MiB against a budget of ${Math.floor(budget)} MiB`,
  };
}

export interface CustomRequest {
  model: string;
  quant: string;
  slots: number;
  ctx: number;
  kv: KvType;
}

export type CustomResult =
  | { ok: true; needMiB: number; budgetMiB: number }
  | {
      ok: false;
      reason: string;
      needMiB?: number;
      budgetMiB: number;
      /** The largest slot count at the asked context and the largest context at the asked slots (0 when none fits). */
      largest: { slots: number; ctx: number };
    };

const MAX_CUSTOM_SLOTS = 64;
const UNKNOWN_MODEL_FAULT = 'unknown model';

/** The reason a request is malformed or names nothing in the catalog, or undefined when it is well formed. */
function requestFault(
  model: SizingModel | undefined,
  file: SizingFile | undefined,
  req: CustomRequest
): string | undefined {
  if (!model) return `unknown model ${req.model}`;
  if (!file) return `${req.model} has no quant ${req.quant}`;
  if (!Number.isInteger(req.slots) || req.slots < 1)
    return 'slots must be a whole number of at least 1';
  if (!Number.isInteger(req.ctx) || req.ctx < 1)
    return 'context must be a whole number of at least 1';
  return undefined;
}

/** The largest slot count at the asked context, and the largest context (whole steps of 1024) at the asked slots. */
function largestFitting(
  need: (s: number, c: number) => number,
  budget: number,
  req: CustomRequest,
  ctxMax: number
) {
  let slots = 0;
  while (slots < MAX_CUSTOM_SLOTS && need(slots + 1, req.ctx) <= budget) slots++;
  let lo = 0;
  let hi = Math.floor(ctxMax / CTX_STEP);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (need(req.slots, mid * CTX_STEP) <= budget) lo = mid;
    else hi = mid - 1;
  }
  return { slots, ctx: lo * CTX_STEP };
}

/** A custom value is admitted when it fits the budget, else refused naming the largest value that fits. */
export function checkCustom(
  models: readonly SizingModel[],
  freeIdleMiB: number,
  totalMiB: number,
  req: CustomRequest,
  options: SizingOptions = {}
): CustomResult {
  const budget = computeBudgetMiB(freeIdleMiB, totalMiB);
  const refuse = (
    reason: string,
    largest = { slots: 0, ctx: 0 },
    needMiB?: number
  ): CustomResult => ({
    ok: false,
    reason,
    budgetMiB: budget,
    largest,
    ...(needMiB === undefined ? {} : { needMiB }),
  });

  const model = models.find((m) => m.id === req.model);
  const file = model?.files.find((f) => f.quant === req.quant);
  const fault = requestFault(model, file, req);
  if (fault || !model || !file) return refuse(fault ?? UNKNOWN_MODEL_FAULT);
  if (req.ctx > model.ctxMax) {
    return refuse(`context ${req.ctx} is above the ${req.model} limit of ${model.ctxMax}`, {
      slots: 0,
      ctx: model.ctxMax,
    });
  }

  const need = (s: number, c: number): number => computeNeedMiB(model, file, s, c, req.kv, options);
  const asked = need(req.slots, req.ctx);
  if (asked <= budget) return { ok: true, needMiB: asked, budgetMiB: budget };

  const largest = largestFitting(need, budget, req, model.ctxMax);
  return refuse(
    `${req.slots} slot(s) x ${req.ctx} context needs ${Math.ceil(asked)} MiB against a budget of ${Math.floor(budget)} MiB: ` +
      `the largest that fits is ${largest.slots} slot(s) at ${req.ctx} context, or ${largest.ctx} context at ${req.slots} slot(s)`,
    largest,
    asked
  );
}
