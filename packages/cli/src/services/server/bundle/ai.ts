/**
 * The on-prem AI models of an air-gapped bundle (PLAN-sma-onprem-ai OP8, Design F), written under `ai/` in the
 * layout the public data bucket serves them in (`AI_ORIGIN`): `channels/stable.json`, `manifests/<seq>.json`, each
 * with its detached `.sig`, and `objects/<sha256>` for the GGUF files. The builder verifies the signed catalog with
 * the pinned key BEFORE it fetches an object, and each object's sha256 against the catalog entry that lists it, so an
 * unsigned catalog or a tampered mirror aborts the build. A default build ships every tier's base quant and the
 * embedding model; `--ai-model` names one model and `--ai-for-vram` the one a card of that size serves. The sums and
 * the manifest bind every file, so `verifyBundle` refuses a changed byte. The offline half picks from what the bundle
 * holds with the same sizing rule the online install uses.
 */

import { dirname, join } from 'node:path';
import { WK_PUBLIC_DATA_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { t } from '../../../i18n/index.js';
import { ValidationError } from '../../../utils/errors.js';
import { outputService } from '../../core/output.js';
import {
  CATALOG_SCHEMA,
  type CatalogEntry,
  type CatalogFile,
  type CatalogManifest,
  verifyCatalog,
  verifyObjectAgainst,
} from '../ai/catalog.js';
import { PINNED_CATALOG_KEYS } from '../ai/catalog-keys.js';
import { buildNotice, LLAMA_CPP_LICENCE_FILE, LLAMA_CPP_MIT, NOTICE_FILE } from '../ai/licences.js';
import { type SizingChoice, type SizingModel, sizeAuto } from '../ai/sizing.js';
import { ServerError } from '../box.js';
import { chatModels, sizingModelOf } from '../install-ai-catalog.js';
import type { ServerDeps } from '../types.js';
import type { BundleManifest, ManifestFile } from './manifest.js';

export const AI_DIR = 'ai';
const CHANNEL = 'stable';
const POINTER = `channels/${CHANNEL}.json`;

/** The public data bucket's `ai/` root, the sibling of `models/`. */
export const AI_ORIGIN = `${WK_PUBLIC_DATA_ORIGIN}/${AI_DIR}`;

/** GGUF architectures of embedding models: the catalog carries no role field. */
const EMBEDDING_ARCHES = new Set(['bert', 'nomic-bert', 'xlm-roberta']);
const isEmbedding = (entry: CatalogEntry): boolean => EMBEDDING_ARCHES.has(entry.arch);

export interface AiBundleOptions {
  /** `--ai-model <id>:<quant>`: that one chat model, with the embedding model. */
  aiModel?: string;
  /** `--ai-for-vram <GB>`: the one chat model and quant a card of that size serves, with the embedding model. */
  aiForVram?: string | number;
}

const objectRel = (sha256: string): string => `objects/${sha256}`;

/** Where one catalog object sits inside a bundle. */
export const aiObjectFile = (sha256: string): string => `${AI_DIR}/${objectRel(sha256)}`;

async function fetchFile(deps: ServerDeps, out: string, rel: string): Promise<ManifestFile> {
  const file = `${AI_DIR}/${rel}`;
  await deps.makeDir(dirname(join(out, file)));
  await deps.release.download(`${AI_ORIGIN}/${rel}`, join(out, file));
  return { file, sha256: await deps.sha256File(join(out, file)) };
}

/**
 * An object, streamed with its sha256 computed on the way and continued from a partial file with a range request.
 * The catalog's sum decides: a finished copy in place is kept, a mismatch aborts the build.
 */
async function fetchObject(
  deps: ServerDeps,
  out: string,
  manifest: CatalogManifest,
  file: CatalogFile
): Promise<ManifestFile> {
  const rel = objectRel(file.sha256);
  const dest = join(out, AI_DIR, rel);
  await deps.makeDir(dirname(dest));
  const sha256 = await deps.release.downloadResume(
    `${AI_ORIGIN}/${rel}`,
    dest,
    file.sha256,
    file.bytes
  );
  // The size is bound by the sha256 the signed catalog lists, so the catalog's own byte count stands in for it.
  verifyObjectAgainst(manifest, file.sha256, { sha256, bytes: file.bytes });
  return { file: `${AI_DIR}/${rel}`, sha256 };
}

/** The licence text of each shipped model, from the link the catalog gives, checked against the catalog's `file_sha256`. */
async function fetchLicenses(
  deps: ServerDeps,
  out: string,
  entries: readonly CatalogEntry[]
): Promise<ManifestFile[]> {
  const records: ManifestFile[] = [];
  const seen = new Set<string>();
  const nameOf = (license: CatalogEntry['license']): string =>
    `${AI_DIR}/licenses/${license.spdx.replace(/[^\w-]+/g, '_')}-${license.file_sha256.slice(0, 8)}.txt`;
  for (const { license } of entries) {
    if (seen.has(license.file_sha256)) continue;
    seen.add(license.file_sha256);
    const file = nameOf(license);
    await deps.makeDir(dirname(join(out, file)));
    await deps.release.download(license.link, join(out, file), 0o644);
    const sha256 = await deps.sha256File(join(out, file));
    if (sha256 !== license.file_sha256) {
      throw new ServerError(
        t('commands.server.bundle.errors.licenseMismatch', {
          url: license.link,
          expected: license.file_sha256,
          actual: sha256,
        })
      );
    }
    records.push({ file, sha256 });
  }
  records.push(
    ...(await writeNotices(deps, out, entries, (e) => nameOf(e.license).slice(AI_DIR.length + 1)))
  );
  return records;
}

/** The llama.cpp MIT text and the NOTICE naming every component, next to the model licences. */
async function writeNotices(
  deps: ServerDeps,
  out: string,
  entries: readonly CatalogEntry[],
  licenceFileOf: (e: CatalogEntry) => string
): Promise<ManifestFile[]> {
  const texts: [string, string][] = [
    [`${AI_DIR}/licenses/${LLAMA_CPP_LICENCE_FILE}`, LLAMA_CPP_MIT],
    [`${AI_DIR}/licenses/${NOTICE_FILE}`, buildNotice(entries, licenceFileOf)],
  ];
  const records: ManifestFile[] = [];
  for (const [file, text] of texts) {
    await deps.writePrivate(join(out, file), text);
    records.push({ file, sha256: await deps.sha256File(join(out, file)) });
  }
  return records;
}

function badAi(value: string): ValidationError {
  return new ValidationError(t('commands.server.ai.errors.badAi', { value }));
}

function vramMiB(forVram: string | number): number {
  const gb = Number(forVram);
  if (!Number.isFinite(gb) || gb <= 0) throw badAi(String(forVram));
  return gb * 1024;
}

/** The chat files the options select: every tier's base quant, one named model, or the one a card serves. */
function chatSelection(
  entries: readonly CatalogEntry[],
  opts: AiBundleOptions
): { entry: CatalogEntry; file: CatalogFile }[] {
  const chat = entries.filter((e) => !isEmbedding(e));
  const pick = (id: string, quant?: string) => {
    const entry = chat.find((e) => e.id === id);
    const file = entry?.files.find((f) => quant === undefined || f.quant === quant);
    if (!entry || !file) throw badAi(quant === undefined ? id : `${id}:${quant}`);
    return [{ entry, file }];
  };
  if (opts.aiModel !== undefined) {
    const colon = opts.aiModel.indexOf(':');
    if (colon <= 0) throw badAi(opts.aiModel);
    return pick(opts.aiModel.slice(0, colon), opts.aiModel.slice(colon + 1));
  }
  if (opts.aiForVram !== undefined) {
    const mib = vramMiB(opts.aiForVram);
    const sized = sizeAuto(chat.map(sizingModelOf), mib, mib);
    if (!sized.ok) {
      throw new ServerError(t('commands.server.ai.errors.doesNotFit', { reason: sized.reason }));
    }
    return pick(sized.choice.model, sized.choice.quant);
  }
  return chat.filter((e) => e.files.length > 0).map((entry) => ({ entry, file: entry.files[0] }));
}

/**
 * Fetch and verify the catalog, then the selected objects; every file written is returned for the records. An empty
 * list means no catalog key is pinned yet (OP9) and nothing was asked for: there is nothing signed to ship.
 */
export async function fetchAi(
  deps: ServerDeps,
  out: string,
  opts: AiBundleOptions
): Promise<ManifestFile[]> {
  if (opts.aiModel !== undefined && opts.aiForVram !== undefined) {
    throw new ValidationError(t('commands.server.bundle.errors.aiModelAndVram'));
  }
  const asked = opts.aiModel !== undefined || opts.aiForVram !== undefined;
  if (PINNED_CATALOG_KEYS.length === 0 && !asked) {
    outputService.warn(t('commands.server.bundle.noCatalogKey'));
    return [];
  }
  outputService.info(t('commands.server.bundle.fetchingAi'));
  const pointer = await fetchFile(deps, out, POINTER);
  const pointerSig = await fetchFile(deps, out, `${POINTER}.sig`);
  const seq = (JSON.parse(await deps.readFile(join(out, pointer.file))) as { seq?: unknown }).seq;
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) {
    throw new ServerError(t('commands.server.bundle.errors.modelsShape', { file: POINTER }));
  }
  const manifestRel = `manifests/${seq}.json`;
  const manifestFile = await fetchFile(deps, out, manifestRel);
  const manifestSig = await fetchFile(deps, out, `${manifestRel}.sig`);
  const bytes = async (f: ManifestFile) => Buffer.from(await deps.readFile(join(out, f.file)));
  const { manifest } = verifyCatalog(
    {
      pointer: await bytes(pointer),
      pointerSig: await bytes(pointerSig),
      manifest: await bytes(manifestFile),
      manifestSig: await bytes(manifestSig),
    },
    { channel: CHANNEL }
  );
  const chosen = chatSelection(manifest.models, opts);
  const embedding = manifest.models.filter(isEmbedding);
  const wanted = [...chosen.map((s) => s.file), ...embedding.map((e) => e.files[0])];
  const records = [pointer, pointerSig, manifestFile, manifestSig];
  for (const file of new Map(wanted.map((f) => [f.sha256, f])).values()) {
    records.push(await fetchObject(deps, out, manifest, file));
  }
  records.push(...(await fetchLicenses(deps, out, [...chosen.map((s) => s.entry), ...embedding])));
  return records;
}

/** What the bundle's `ai/` holds, read back from its own verified catalog: only entries whose file shipped. */
async function bundledCatalog(
  deps: ServerDeps,
  dir: string,
  manifest: BundleManifest
): Promise<{ chat: SizingModel[]; entries: CatalogEntry[] } | undefined> {
  if (!manifest.ai || manifest.ai.length === 0) return undefined;
  const shipped = new Set(manifest.ai.map((f) => f.file));
  const read = async (rel: string) => Buffer.from(await deps.readFile(join(dir, AI_DIR, rel)));
  const pointer = await read(POINTER);
  const seq = (JSON.parse(pointer.toString('utf8')) as { seq: number }).seq;
  const { manifest: catalog } = verifyCatalog(
    {
      pointer,
      pointerSig: await read(`${POINTER}.sig`),
      manifest: await read(`manifests/${seq}.json`),
      manifestSig: await read(`manifests/${seq}.json.sig`),
    },
    { channel: CHANNEL }
  );
  if (catalog.schema !== CATALOG_SCHEMA) return undefined;
  // A file the build left out (`--ai-model`, `--ai-for-vram`) is not a candidate on this box either.
  const present = (e: CatalogEntry): CatalogEntry => ({
    ...e,
    files: e.files.filter((f) => shipped.has(aiObjectFile(f.sha256))),
  });
  const entries = catalog.models.map(present).filter((e) => e.files.length > 0);
  return { chat: chatModels(entries), entries };
}

export interface AiBundleChoice extends SizingChoice {
  /** The bundle paths of the chat and embedding GGUF files to copy. */
  chatFile: string;
  embedFile: string;
}

/** The bundled model this box's GPU serves, or undefined when the bundle holds none or no tier fits. */
export async function chooseBundledAi(
  deps: ServerDeps,
  dir: string,
  manifest: BundleManifest,
  gpu: { freeMiB: number; totalMiB: number }
): Promise<AiBundleChoice | undefined> {
  const bundled = await bundledCatalog(deps, dir, manifest);
  if (!bundled) return undefined;
  const sized = sizeAuto(bundled.chat, gpu.freeMiB, gpu.totalMiB);
  if (!sized.ok) return undefined;
  const { choice } = sized;
  const chosen = bundled.entries
    .find((e) => e.id === choice.model)
    ?.files.find((f) => f.quant === choice.quant);
  const embed = bundled.entries.find(isEmbedding)?.files[0];
  if (!chosen || !embed) return undefined;
  return {
    ...choice,
    chatFile: aiObjectFile(chosen.sha256),
    embedFile: aiObjectFile(embed.sha256),
  };
}
