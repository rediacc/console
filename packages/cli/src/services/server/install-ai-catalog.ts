/**
 * The install's read of the signed AI catalog (PLAN-sma-onprem-ai Design A and C): the channel pointer, the manifest it
 * names and their detached signatures come from the public data bucket's `ai/` prefix through the release host, are
 * verified against the pinned catalog key, and the chat models are reduced to what the sizing rule reads. A catalog
 * that cannot be fetched or verified is a `CatalogError` or a `ServerError`; the caller decides what that means.
 */

import {
  type CatalogChannel,
  type CatalogEntry,
  CatalogError,
  verifyCatalog,
} from './ai/catalog.js';
import type { SizingModel } from './ai/sizing.js';
import type { ServerDeps } from './types.js';

export const AI_CHANNEL: CatalogChannel = 'stable';

/** GGUF architectures of embedding models: the catalog carries no role field, so these are not chat candidates. */
const EMBEDDING_ARCHES = new Set(['bert', 'nomic-bert', 'xlm-roberta']);

export interface LoadedCatalog {
  seq: number;
  models: SizingModel[];
}

/** The `ai/` root on the release host: the channel's origin without its `/cli` path. */
function aiBase(deps: ServerDeps): string {
  return `${deps.release.baseUrl().replace(/\/cli$/, '')}/ai`;
}

export function sizingModelOf(entry: CatalogEntry): SizingModel {
  const kv = entry.kv;
  return {
    id: entry.id,
    rank: entry.rank,
    ctxMax: entry.ctx_max,
    overheadMiB: entry.overhead_mib,
    kv: {
      blockCount: kv.block_count,
      sharedKvLayers: kv.shared_kv_layers,
      headCountKv: kv.head_count_kv,
      keyLength: kv.key_length,
      valueLength: kv.value_length,
      keyLengthSwa: kv.key_length_swa,
      valueLengthSwa: kv.value_length_swa,
      slidingWindow: kv.sliding_window,
      swaPattern: kv.swa_pattern.map((flag) => flag !== 0),
    },
    files: entry.files.map((f) => ({ quant: f.quant, qat: f.qat, bytes: f.bytes })),
  };
}

/** The seq the unverified pointer names, accepted only as a whole number so it cannot steer the URL. */
function seqOf(pointer: Uint8Array): number {
  let seq: unknown;
  try {
    seq = (JSON.parse(Buffer.from(pointer).toString('utf8')) as { seq?: unknown }).seq;
  } catch {
    throw new CatalogError('bad-shape', 'the pointer is not JSON');
  }
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) {
    throw new CatalogError('bad-shape', 'the pointer names no whole-number seq');
  }
  return seq;
}

/** The entries the sizing rule may pick as the chat model. */
export function chatModels(entries: readonly CatalogEntry[]): SizingModel[] {
  return entries.filter((entry) => !EMBEDDING_ARCHES.has(entry.arch)).map(sizingModelOf);
}

export async function loadCatalog(deps: ServerDeps): Promise<LoadedCatalog> {
  const base = aiBase(deps);
  const bytes = async (url: string): Promise<Uint8Array> =>
    Buffer.from(await deps.release.fetchText(url));
  const pointerUrl = `${base}/channels/${AI_CHANNEL}.json`;
  const pointer = await bytes(pointerUrl);
  const pointerSig = await bytes(`${pointerUrl}.sig`);
  // The pointer names its manifest by seq; it is parsed here only to build the URL and verified in full below.
  const manifestUrl = `${base}/manifests/${seqOf(pointer)}.json`;
  const manifest = await bytes(manifestUrl);
  const manifestSig = await bytes(`${manifestUrl}.sig`);
  const verified = verifyCatalog(
    { pointer, pointerSig, manifest, manifestSig },
    { channel: AI_CHANNEL }
  );
  return {
    seq: verified.manifest.seq,
    models: chatModels(verified.manifest.models),
  };
}
