/**
 * The two upstream readers of the small-model-ai engine pins (PLAN-sma-foundation SF7): a ghcr
 * image source and a Hugging Face file source. Neither downloads a model or an image layer.
 *
 *   ghcr-image  The images of a project that tags a build number per image (ggml-org/llama.cpp
 *               pushes `ghcr.io/ggml-org/llama.cpp:server-cuda-b<N>`). The candidates are read
 *               from the registry itself: its tag list after the pinned tag (ghcr lists tags in
 *               push order, so `last=<pinned tag>` answers what was pushed since), narrowed to
 *               `<imageTagPrefix><N>` with N above the pinned one. Each candidate's manifest
 *               digest (the sha256 of the manifest bytes the registry serves for that tag) is the
 *               pin, and the index's own `org.opencontainers.image.created` annotation dates it.
 *               GitHub releases are not read: llama.cpp pushes an image for a build that has no
 *               release and marks every release a prerelease, so a release list named builds with
 *               no image and missed the builds that had one, and the pin read `current` against
 *               a registry several builds ahead (b13024 pinned, b13209 served, 2026-12-12).
 *   hf-file     One file of a Hugging Face model repository. The pinned value is the revision (a
 *               commit sha), the pinned hash is the sha256 the repository's tree records for the
 *               file (the LFS oid), read from the API without fetching the weights. The newest
 *               revision of `main` is the one candidate, dated by its commit.
 */
import crypto from 'node:crypto';
import { UnreadableListing } from '../../upstream.js';
import type { PinSource } from '../registry.js';
import type { Dated, Upstream } from './toolchain-upstream.js';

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

/** One page of the registry's tag list, in push order, after the tag `last`. */
export const ghcrTagsUrl = (image: string, last: string): string =>
  `${GHCR_BASE}/${image}/tags/list?n=${TAG_PAGE}&last=${encodeURIComponent(last)}`;

/** Tags per tag-list page, and the most pages read in one inspection. */
const TAG_PAGE = 1000;
const MAX_PAGES = 10;

function need(s: PinSource, ...keys: Array<keyof PinSource>): void {
  for (const k of keys)
    if (typeof s[k] !== 'string' || s[k] === '')
      throw new UnreadableListing(`a ${s.type} source needs \`${k}\` in the registry`);
}

const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The instant an image index or manifest says it was created, or null when it says nothing. */
function createdMs(body: string): number | null {
  try {
    const at = (JSON.parse(body) as { annotations?: Record<string, unknown> }).annotations?.[
      'org.opencontainers.image.created'
    ];
    const ms = typeof at === 'string' ? Date.parse(at) : Number.NaN;
    return Number.isNaN(ms) ? null : ms;
  } catch {
    throw new UnreadableListing('the manifest is not JSON');
  }
}

/** Builds of `source.image` newer than `current`, newest first, each with its manifest digest and creation date. */
export async function ghcrImageReleases(
  up: Upstream,
  source: PinSource,
  who: string,
  current: string | null
): Promise<AiFound[]> {
  need(source, 'image', 'imageTagPrefix');
  const { image, imageTagPrefix } = source as Required<PinSource>;
  if (current === null || !/^\d+$/.test(current))
    throw new UnreadableListing(
      `the pinned build \`${current ?? ''}\` is not a number, so the tags pushed after it cannot be listed`
    );
  const own = new RegExp(`^${escapeRe(imageTagPrefix)}(\\d+)$`);
  const seen = new Set<string>();
  let last = `${imageTagPrefix}${current}`;
  for (let page = 0; page < MAX_PAGES; page++) {
    const raw = (await up.json(ghcrTagsUrl(image, last), who)) as { tags?: unknown } | null;
    if (!raw || !Array.isArray(raw.tags))
      throw new UnreadableListing(`${image}: the tag list has no \`tags\` array`);
    const tags = raw.tags.filter((t): t is string => typeof t === 'string');
    for (const t of tags) {
      const n = own.exec(t)?.[1];
      if (n !== undefined && Number(n) > Number(current)) seen.add(n);
    }
    if (tags.length < TAG_PAGE) break;
    last = tags[tags.length - 1] as string;
  }
  const out: AiFound[] = [];
  for (const n of [...seen].sort((x, y) => Number(y) - Number(x)).slice(0, CANDIDATES)) {
    const tag = `${imageTagPrefix}${n}`;
    const body = await up.text(ghcrManifestUrl(image, tag), who);
    out.push({
      version: n,
      publishedMs: createdMs(body),
      digests: new Map([[tag, sha256Hex(body)]]),
    });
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
