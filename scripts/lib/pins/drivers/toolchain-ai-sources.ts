/**
 * The two upstream readers of the small-model-ai engine pins (PLAN-sma-foundation SF7): a ghcr
 * image source and a Hugging Face file source. Neither downloads a model or an image layer.
 *
 *   ghcr-image  The images of a project that tags a build per release (ggml-org/llama.cpp tags
 *               `b<N>` and publishes `ghcr.io/ggml-org/llama.cpp:server-cuda-b<N>`). The releases
 *               of `repo` named `<tagPrefix><N>` date each build; the image tag
 *               `<imageTagPrefix><N>` must exist in the registry, and its manifest digest (the
 *               sha256 of the manifest bytes the registry serves for that tag) is the pin. A build
 *               whose image is not pushed yet is skipped, never offered without its digest.
 *   hf-file     One file of a Hugging Face model repository. The pinned value is the revision (a
 *               commit sha), the pinned hash is the sha256 the repository's tree records for the
 *               file (the LFS oid), read from the API without fetching the weights. The newest
 *               revision of `main` is the one candidate, dated by its commit.
 */
import crypto from 'node:crypto';
import { WK_GH_API_BASE } from '../../../../packages/shared/src/config/well-known.generated.js';
import { NotCompared, UnreadableListing } from '../../upstream.js';
import type { PinSource } from '../registry.js';
import { byNewest, type Dated, newerThan, type Upstream } from './toolchain-upstream.js';

export const GHCR_BASE = 'https://ghcr.io/v2';
export const HF_API = 'https://huggingface.co/api/models';

/** How many of the newest candidate builds are resolved to a digest (one request each). */
const CANDIDATES = 5;

export interface AiFound extends Dated {
  /** asset name -> bare sha256 hex: `<imageTagPrefix><N>` for an image, the file path for a file. */
  digests: Map<string, string>;
}

export const sha256Hex = (text: string): string =>
  crypto.createHash('sha256').update(text).digest('hex');

export const ghcrManifestUrl = (image: string, tag: string): string =>
  `${GHCR_BASE}/${image}/manifests/${tag}`;

const releasesUrl = (repo: string): string =>
  `${WK_GH_API_BASE}/repos/${repo}/releases?per_page=50`;

function need(s: PinSource, ...keys: Array<keyof PinSource>): void {
  for (const k of keys)
    if (typeof s[k] !== 'string' || s[k] === '')
      throw new UnreadableListing(`a ${s.type} source needs \`${k}\` in the registry`);
}

/** Builds of `source.image` newer than `current`, newest first, each with its manifest digest. */
export async function ghcrImageReleases(
  up: Upstream,
  source: PinSource,
  who: string,
  current: string | null
): Promise<AiFound[]> {
  need(source, 'image', 'repo', 'imageTagPrefix');
  const { image, repo, imageTagPrefix } = source as Required<PinSource>;
  const prefix = source.tagPrefix ?? '';
  const raw = await up.json(releasesUrl(repo), who);
  if (!Array.isArray(raw)) throw new UnreadableListing('the response is not a release list');
  const builds: Dated[] = [];
  for (const r of raw as Array<{
    tag_name?: string;
    published_at?: string;
    draft?: boolean;
    prerelease?: boolean;
  } | null>) {
    const tag = r?.tag_name ?? '';
    if (!r || r.draft || r.prerelease || !tag.startsWith(prefix)) continue;
    const n = tag.slice(prefix.length);
    if (!/^\d+$/.test(n)) continue;
    builds.push({ version: n, publishedMs: r.published_at ? Date.parse(r.published_at) : null });
  }
  if (builds.length === 0)
    throw new UnreadableListing(`no release of ${repo} is tagged ${prefix}<number>`);
  const out: AiFound[] = [];
  for (const b of newerThan(byNewest(builds), current).slice(0, CANDIDATES)) {
    const tag = `${imageTagPrefix}${b.version}`;
    let body: string;
    try {
      body = await up.text(ghcrManifestUrl(image, tag), who);
    } catch (err) {
      if (err instanceof NotCompared) continue;
      throw err;
    }
    out.push({ ...b, digests: new Map([[tag, sha256Hex(body)]]) });
  }
  return out;
}

interface HfTreeEntry {
  path?: string;
  type?: string;
  lfs?: { oid?: string };
}

/** The newest `main` revision of `source.repo`, with the sha256 of `source.file` at it, or none when it is the pinned one. */
export async function hfFileReleases(
  up: Upstream,
  source: PinSource,
  who: string,
  current: string | null
): Promise<AiFound[]> {
  need(source, 'repo', 'file');
  const { repo, file } = source as Required<PinSource>;
  const commits = await up.json(`${HF_API}/${repo}/commits/main`, who);
  const head = Array.isArray(commits)
    ? (commits[0] as { id?: string; date?: string } | undefined)
    : undefined;
  if (!head?.id || !/^[0-9a-f]{40}$/.test(head.id))
    throw new UnreadableListing(`${repo}: the commit list of main has no revision`);
  if (head.id === current) return [];
  const tree = await up.json(`${HF_API}/${repo}/tree/${head.id}`, who);
  if (!Array.isArray(tree)) throw new UnreadableListing(`${repo}: the tree is not a list`);
  const hit = (tree as Array<HfTreeEntry | null>).find((e) => e?.path === file);
  const oid = hit?.lfs?.oid;
  if (!oid || !/^[0-9a-f]{64}$/.test(oid))
    throw new UnreadableListing(
      `${repo}@${head.id}: ${file} has no LFS sha256 in the tree (a file outside LFS is not pinned by this source)`
    );
  return [
    {
      version: head.id,
      publishedMs: head.date ? Date.parse(head.date) : null,
      digests: new Map([[file, oid]]),
    },
  ];
}
