/**
 * The `ai` install step (PLAN-sma-onprem-ai Design A): what the operator asked for (`--ai`, `--ai-slots`,
 * `--ai-ctx`, `--ai-kv`), the fresh GPU probe over SSH, the choice from the signed catalog through the sizing rule,
 * and the `AI_*` values the settings step writes. Nothing is asked mid-run: auto becomes `off` with a recorded reason
 * when the box cannot serve a model, and a custom value that does not fit is refused naming the largest that does.
 * Only NVIDIA GPUs are sized (the inventory reports no VRAM size for the others); a box with several is sized on its
 * largest card.
 */

import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { outputService } from '../core/output.js';
import { CatalogError } from './ai/catalog.js';
import {
  type CustomRequest,
  checkCustom,
  type KvType,
  sizeAuto,
  TARGET_CTX,
  TARGET_SLOTS,
} from './ai/sizing.js';
import { RENET_PATH, rdcMust, ServerError } from './box.js';
import { chooseBundledAi } from './bundle/ai.js';
import type { BundleManifest } from './bundle/manifest.js';
import { loadCatalog } from './install-ai-catalog.js';
import type { InstallOptions } from './install-options.js';
import type { AiRecord } from './state.js';
import { AI_KV_TYPES, type ServerDeps } from './types.js';

const DEFAULT_AI_KV = 'f16';
const DEFAULT_AI_MODE = 'auto';

export type AiRequest = { kind: 'auto' } | { kind: 'off' } | ({ kind: 'custom' } & CustomRequest);

/** `<model>:<quant>`: names the box's secrets.env can hold, so a bad one is refused here and not at the settings step. */
const NAMED = /^[\w.+-]+:[\w.+-]+$/;
const WHOLE = /^[1-9]\d*$/;

function wholeNumber(flag: string, raw: string): number {
  if (!WHOLE.test(raw))
    throw new ValidationError(t('commands.server.ai.errors.notWhole', { flag, value: raw }));
  return Number(raw);
}

/** The tuning flags given, by name. */
function tuningFlags(opts: InstallOptions): string[] {
  const given: [string, string | undefined][] = [
    ['--ai-slots', opts.aiSlots],
    ['--ai-ctx', opts.aiCtx],
    ['--ai-kv', opts.aiKv],
  ];
  return given.filter(([, value]) => value !== undefined).map(([flag]) => flag);
}

function parseCustom(given: string, opts: InstallOptions): AiRequest {
  const colon = given.indexOf(':');
  if (!NAMED.test(given) || colon <= 0) {
    throw new ValidationError(t('commands.server.ai.errors.badAi', { value: given }));
  }
  const kv = opts.aiKv ?? DEFAULT_AI_KV;
  if (!(AI_KV_TYPES as readonly string[]).includes(kv)) {
    throw new ValidationError(
      t('commands.server.ai.errors.badKv', { value: kv, allowed: AI_KV_TYPES.join(', ') })
    );
  }
  return {
    kind: 'custom',
    model: given.slice(0, colon),
    quant: given.slice(colon + 1),
    slots: opts.aiSlots === undefined ? TARGET_SLOTS : wholeNumber('--ai-slots', opts.aiSlots),
    ctx: opts.aiCtx === undefined ? TARGET_CTX : wholeNumber('--ai-ctx', opts.aiCtx),
    kv: kv as KvType,
  };
}

/** The request the flags state, refused before any machine change when a flag is malformed or stray. */
export function parseAiRequest(opts: InstallOptions): AiRequest {
  const given = opts.ai ?? DEFAULT_AI_MODE;
  if (given !== 'auto' && given !== 'off') return parseCustom(given, opts);
  const tuning = tuningFlags(opts);
  if (tuning.length > 0) {
    throw new ValidationError(
      t('commands.server.ai.errors.tuningNeedsModel', { flags: tuning.join(', '), ai: given })
    );
  }
  return { kind: given };
}

interface Gpu {
  uuid: string;
  name: string;
  totalMiB: number;
  freeMiB: number;
}

interface GpuRowJson {
  vendor?: string;
  uuid?: string;
  name?: string;
  memory_total_mib?: number;
  memory_free_mib?: number;
}

type Probe = { gpu: Gpu } | { none: 'no-gpu' | 'probe-failed'; detail?: string };

/** A fresh `renet system gpu-list --live` on the machine; the largest NVIDIA card, or why there is none. */
export async function probeGpu(deps: ServerDeps, machine: string): Promise<Probe> {
  const result = await deps.ssh(
    machine,
    `sudo -n ${RENET_PATH} system gpu-list --live --output json`
  );
  if (result.code !== 0) {
    return { none: 'probe-failed', detail: result.stderr.trim().split('\n').at(-1) ?? '' };
  }
  let rows: GpuRowJson[];
  try {
    const report = JSON.parse(result.stdout) as { inventory?: { gpus?: GpuRowJson[] | null } };
    rows = report.inventory?.gpus ?? [];
  } catch {
    return { none: 'probe-failed', detail: 'not JSON' };
  }
  const nvidia = rows
    .filter((r) => r.vendor === 'nvidia' && (r.memory_total_mib ?? 0) > 0)
    .sort((a, b) => (b.memory_total_mib ?? 0) - (a.memory_total_mib ?? 0))[0];
  if (!nvidia) return { none: 'no-gpu' };
  return {
    gpu: {
      uuid: nvidia.uuid ?? '',
      name: nvidia.name ?? '',
      totalMiB: nvidia.memory_total_mib ?? 0,
      freeMiB: nvidia.memory_free_mib ?? 0,
    },
  };
}

/** The operator-facing text of an off reason; each key is a literal so the key-usage gate sees every leaf. */
export function aiReasonText(reason: NonNullable<AiRecord['reason']>, detail?: string): string {
  const d = { detail: detail ?? '' };
  const texts: Record<NonNullable<AiRecord['reason']>, () => string> = {
    flag: () => t('commands.server.ai.reasons.flag', d),
    offline: () => t('commands.server.ai.reasons.offline', d),
    'no-gpu': () => t('commands.server.ai.reasons.no-gpu', d),
    'probe-failed': () => t('commands.server.ai.reasons.probe-failed', d),
    catalog: () => t('commands.server.ai.reasons.catalog', d),
    'too-small': () => t('commands.server.ai.reasons.too-small', d),
  };
  return texts[reason]();
}

const off = (reason: NonNullable<AiRecord['reason']>, detail?: string): AiRecord => ({
  mode: 'off',
  reason,
  ...(detail ? { detail } : {}),
  measured: false,
});

/** The verified catalog, or why it could not be read; only a catalog or release-host failure is a reason, anything else is a bug and propagates. */
async function readCatalog(
  deps: ServerDeps
): Promise<{ catalog: Awaited<ReturnType<typeof loadCatalog>> } | { failed: string }> {
  try {
    return { catalog: await loadCatalog(deps) };
  } catch (error) {
    if (error instanceof ServerError || error instanceof CatalogError) {
      return { failed: error.message };
    }
    throw error;
  }
}

const gpuFields = (gpu: Gpu) => ({
  gpuUuid: gpu.uuid,
  gpuName: gpu.name,
  gpuTotalMiB: gpu.totalMiB,
  gpuFreeMiB: gpu.freeMiB,
});

/** The bundled model this box's card serves, recorded as an auto choice; `too-small` when no bundled tier fits. */
async function resolveBundled(
  deps: ServerDeps,
  bundle: { dir: string; manifest: BundleManifest },
  gpu: Gpu
): Promise<AiRecord> {
  const choice = await chooseBundledAi(deps, bundle.dir, bundle.manifest, gpu);
  if (!choice) return off('too-small');
  const { model, quant, slots, ctx, kv } = choice;
  return { mode: 'auto', model, quant, slots, ctx, kv, ...gpuFields(gpu), measured: false };
}

/** An absent or unusable GPU or catalog turns auto off with its reason; a model the operator named is refused instead. */
function unavailable(
  request: AiRequest,
  reason: NonNullable<AiRecord['reason']>,
  detail?: string
): AiRecord {
  if (request.kind === 'custom') {
    throw new ServerError(
      t('commands.server.ai.errors.customUnavailable', {
        reason: aiReasonText(reason, detail),
      })
    );
  }
  return off(reason, detail);
}

/** The record of a catalog-backed choice: the operator's custom values when they fit the card, else the sized tier. */
function catalogRecord(
  catalog: Awaited<ReturnType<typeof loadCatalog>>,
  request: Exclude<AiRequest, { kind: 'off' }>,
  gpu: Gpu
): AiRecord {
  const base = { catalogSeq: catalog.seq, ...gpuFields(gpu), measured: false };
  if (request.kind === 'custom') {
    const checked = checkCustom(catalog.models, gpu.freeMiB, gpu.totalMiB, request);
    if (!checked.ok) {
      throw new ValidationError(
        t('commands.server.ai.errors.doesNotFit', { reason: checked.reason })
      );
    }
    const { model, quant, slots, ctx, kv } = request;
    return { mode: 'custom', model, quant, slots, ctx, kv, ...base };
  }
  const sized = sizeAuto(catalog.models, gpu.freeMiB, gpu.totalMiB);
  if (!sized.ok) return off('too-small', sized.reason);
  const { model, quant, slots, ctx, kv } = sized.choice;
  return { mode: 'auto', model, quant, slots, ctx, kv, ...base };
}

/** The choice for this box, or the refusal of a custom value that does not fit. Runs before settings write anything. */
export async function resolveAi(
  deps: ServerDeps,
  machine: string,
  request: AiRequest,
  offline: boolean,
  bundle?: { dir: string; manifest: BundleManifest }
): Promise<AiRecord> {
  if (request.kind === 'off') return off('flag');
  const custom = request.kind === 'custom';
  // An air-gapped box has no catalog to fetch; a bundle that carries models is sized from its own verified catalog.
  const carriesModels = (bundle?.manifest.ai?.length ?? 0) > 0;
  const bundled = offline && !custom && carriesModels ? bundle : undefined;
  if (offline && !bundled) return unavailable(request, 'offline');
  const probe = await probeGpu(deps, machine);
  if ('none' in probe) return unavailable(request, probe.none, probe.detail);
  if (bundled) return resolveBundled(deps, bundled, probe.gpu);
  const read = await readCatalog(deps);
  if ('failed' in read) return unavailable(request, 'catalog', read.failed);
  return catalogRecord(read.catalog, request, probe.gpu);
}

/** The device that the AI services of the template ask for. */
const AI_DEVICE = 'nvidia.com/gpu=all';

/** Whether this install may end with an AI that needs the GPU. It is asked before the first step, so the machine is not probed yet: without a GPU the AI is left out later, and nothing is given. */
const mayServeAi = (request: AiRequest, manifest: BundleManifest | undefined, offline: boolean) =>
  request.kind !== 'off' && (!offline || (manifest?.ai?.length ?? 0) > 0);

/** Name the device before anything starts. On a terminal it is a question, and a no switches the AI off. */
export async function agreeOnDevice(
  request: AiRequest,
  { repo, manifest, offline }: { repo: string; manifest?: BundleManifest; offline: boolean },
  confirm: ((message: string) => Promise<boolean>) | undefined
): Promise<AiRequest> {
  if (!mayServeAi(request, manifest, offline)) return request;
  const about = { repo, device: AI_DEVICE };
  if (!confirm) {
    outputService.info(t('commands.server.ai.devicePlan', about));
    return request;
  }
  return (await confirm(t('commands.server.ai.deviceAsk', about))) ? request : { kind: 'off' };
}

/** Give the device to the repository of the server, and to no other one. Without an AI nothing is given. */
export async function giveDevice(
  deps: ServerDeps,
  repo: string,
  record: AiRecord | undefined
): Promise<void> {
  if (!record || record.mode === 'off') return;
  await rdcMust(deps, ['repo', 'gpu', 'grant', repo, '--device', AI_DEVICE]);
  outputService.info(t('commands.server.ai.deviceGiven', { repo, device: AI_DEVICE }));
}

/** The non-secret box values for the record; `off` carries the mode alone, so the template starts no AI service. */
export function aiEnv(record: AiRecord | undefined): Record<string, string> {
  if (!record || record.mode === 'off') return { AI_MODE: 'off' };
  return {
    AI_MODE: record.mode,
    AI_MODEL: record.model ?? '',
    AI_QUANT: record.quant ?? '',
    AI_SLOTS: String(record.slots ?? ''),
    AI_CTX: String(record.ctx ?? ''),
    AI_KV: record.kv ?? '',
  };
}
