/**
 * What the embed, devcontainer and toolchain drivers read from upstream, and the one seam that
 * lets their selftests read a fixture instead (agent/plans/PLAN-pins-command.md Design 3).
 *
 * Each reader answers a list of the releases NEWER than the pinned value, newest first, with the
 * publish instant the release-age window judges. A reader never decides eligibility: the core
 * judges `publishedMs` through scripts/lib/release-age.ts, so a source that carries no date
 * answers null and the core defers the release (an unknown age fails closed).
 *
 * Every request goes through scripts/lib/upstream.ts, so the retry budget, the token handling
 * and the wording of an unreachable finding are the ones every freshness gate uses. A request
 * that was not answered throws NotCompared, and an answer that cannot be used throws
 * UnreadableListing; the driver turns either into a refusal or an "uncompared" view.
 */
import crypto from 'node:crypto';
import {
  WK_GH_API_BASE,
  WK_NPM_REGISTRY,
} from '../../../../packages/shared/src/config/well-known.generated.js';
import { githubApiHeaders } from '../../github-token.js';
import {
  askUpstream,
  type Failure,
  NotCompared,
  retryUpstream,
  UnreadableListing,
} from '../../upstream.js';
import { type FirstSeenLedger, indexedAtMs } from '../first-seen.js';

const USER_AGENT = 'rediacc-pins';

/** The network the three drivers read, so a selftest answers from a fixture. */
export interface Upstream {
  json(url: string, who: string): Promise<unknown>;
  text(url: string, who: string): Promise<string>;
  /** The Last-Modified instant of a resource (HEAD), or null when the host sends none or the request fails. */
  lastModified(url: string, who: string): Promise<number | null>;
  /**
   * The sha256 of the bytes at `url`, for an upstream that publishes no digest beside its
   * assets (AWS's versioned aws CLI installers): the driver downloads the asset and hashes it.
   * Optional, so a fixture that never names such an asset needs no answer for it.
   */
  sha256?(url: string, who: string): Promise<string>;
}

/** A whole installer is tens of megabytes, so its download gets far more than the 15 s listing budget. */
const ASSET_TIMEOUT_MS = 300_000;

/**
 * One GET of a binary asset, hashed as it arrives; a non-2xx or a dropped connection is a failed attempt. A 5xx, a 408 and a 429
 * are an outage (`unreachable`: asked again, and a red that names the host), the same class as a listing's: only a definite
 * answer (404, 401, a refused token) is not.
 */
export async function hashOnce(url: string, who: string): Promise<{ value: string } | Failure> {
  try {
    const res = await fetch(url, {
      headers: headersFor(url),
      signal: AbortSignal.timeout(ASSET_TIMEOUT_MS),
    });
    if (!res.ok || res.body === null) {
      const transient = res.status === 408 || res.status === 429 || res.status >= 500;
      return {
        what: `HTTP ${res.status} for ${who}`,
        retry: transient,
        status: res.status,
        retryAfterS: null,
        unreachable: transient,
      };
    }
    const hash = crypto.createHash('sha256');
    for await (const chunk of res.body) hash.update(chunk);
    return { value: hash.digest('hex') };
  } catch (err) {
    const what = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return {
      what,
      retry: true,
      status: null,
      retryAfterS: null,
      unreachable: true,
    };
  }
}

/** ghcr.io answers a public image to the anonymous bearer `QQ==` (base64 of ":"), and serves the index form of a multi-arch tag only to an Accept that names it. */
const GHCR_HEADERS = {
  Authorization: 'Bearer QQ==',
  Accept: [
    'application/vnd.oci.image.index.v1+json',
    'application/vnd.docker.distribution.manifest.list.v2+json',
    'application/vnd.oci.image.manifest.v1+json',
    'application/vnd.docker.distribution.manifest.v2+json',
  ].join(', '),
};

const headersFor = (url: string): Record<string, string> =>
  url.startsWith(`${WK_GH_API_BASE}/`)
    ? githubApiHeaders(USER_AGENT)
    : url.startsWith('https://ghcr.io/v2/')
      ? { 'User-Agent': USER_AGENT, ...GHCR_HEADERS }
      : { 'User-Agent': USER_AGENT };

/** Ask once per URL for the life of the run: inspect and plan read the same listing. */
function memo<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let hit = cache.get(key);
  if (!hit) {
    hit = make();
    cache.set(key, hit);
  }
  return hit;
}

export function networkUpstream(): Upstream {
  const bodies = new Map<string, Promise<string>>();
  const dates = new Map<string, Promise<number | null>>();
  const text = (url: string, who: string): Promise<string> =>
    memo(bodies, url, async () => (await askUpstream({ url, headers: headersFor(url), who })).body);
  return {
    text,
    async json(url, who) {
      const body = await text(url, who);
      try {
        return JSON.parse(body);
      } catch {
        throw new UnreadableListing(`${new URL(url).host}${new URL(url).pathname}: not JSON`);
      }
    },
    lastModified: (url, who) =>
      memo(dates, url, async () => {
        try {
          const head = await askUpstream({
            url,
            headers: headersFor(url),
            who,
            method: 'HEAD',
          });
          const raw = head.headers.get('last-modified');
          const ms = raw === null ? Number.NaN : Date.parse(raw);
          return Number.isNaN(ms) ? null : ms;
        } catch (err) {
          if (err instanceof NotCompared) return null;
          throw err;
        }
      }),
    sha256: (url, who) =>
      memo(bodies, `sha256:${url}`, () => {
        const u = new URL(url);
        return retryUpstream({ asked: `GET ${u.host}${u.pathname}`, host: u.host, who }, () =>
          hashOnce(url, who)
        );
      }),
  };
}

/** The GitHub REST API path as a full URL. */
export const gh = (apiPath: string): string => `${WK_GH_API_BASE}${apiPath}`;

// ---- versions -------------------------------------------------------------------------------

/** A release version this tool will take: dotted numbers and an optional build suffix (`1.37.1+k3s1`). */
const STABLE = /^\d+(?:\.\d+)+(?:\+[0-9A-Za-z.]+)?$/;
export const isStable = (v: string): boolean => STABLE.test(v);

function segments(v: string): number[] {
  const [core, meta = ''] = v.replace(/^v/i, '').split('+');
  return [
    ...core.split(/[.-]/).map((s) => Number.parseInt(s, 10) || 0),
    Number.parseInt(meta.replace(/\D/g, ''), 10) || 0,
  ];
}

/** Negative when a < b, positive when a > b. The comparison the embed and devcontainer gates use. */
export function compareVersions(a: string, b: string): number {
  const x = segments(a);
  const y = segments(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Newest first. */
export const byNewest = <T extends { version: string }>(list: T[]): T[] =>
  [...list].sort((a, b) => compareVersions(b.version, a.version));

export const newerThan = <T extends { version: string }>(list: T[], current: string | null): T[] =>
  current === null ? list : list.filter((r) => compareVersions(r.version, current) > 0);

// ---- GitHub releases and tags ---------------------------------------------------------------

export interface GhRelease {
  version: string;
  publishedMs: number | null;
  /** Release asset filename -> bare sha256 hex, from the API's `digest` field. */
  digests: Map<string, string>;
}

interface RawRelease {
  tag_name?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: Array<{ name?: string; digest?: string }>;
}

/**
 * Stable releases of a repository whose tag starts with `prefix`, newest first. The list
 * endpoint, never /releases/latest: on a monorepo that answers with whichever component shipped
 * last. A repository that tags without cutting releases (CRIU) answers an empty list, and the
 * tags are read instead, each dated by its commit; only the `current`-newer ones are dated, so
 * the fallback costs a request per candidate rather than per tag.
 */
/**
 * THE PAGE SIZE OF A RELEASE LIST, and why it is not 100. GitHub answers 502 or 504 when it cannot build a page in about
 * 10 s, and a release page costs what its assets cost. MEASURED 2026-12-09: opentofu/opentofu answered per_page=100 with
 * HTTP 504 on every try (11.2 s, 11.4 s; ci:quick logged it as 502, 504 and a dropped socket on most runs since
 * 2026-11-29), per_page=30 with 200 (10.3 MB, 4.9 s), and per_page=25 with 200 on each of pages 1 to 4 (8.2 to 8.6 MB,
 * 4.2 to 4.8 s). The retry in scripts/lib/upstream.ts cannot clear a request the server can never answer in time, so
 * check:ci-pin-freshness reported cli-tool:opentofu as an upstream outage on most runs (PLAN-local-load-github-feed.md
 * LG10). The list is read in pages of RELEASES_PER_PAGE up to RELEASES_DEPTH releases, the depth the single per_page=100
 * read had, stopping at the first short page; no early stop at the pinned release, since a newer major created before a
 * backport of the pinned line sits on a later page and its line would go undated.
 */
const RELEASES_PER_PAGE = 25;
const RELEASES_DEPTH = 100;

export async function githubReleases(
  up: Upstream,
  repo: string,
  prefix: string,
  who: string,
  current: string | null
): Promise<GhRelease[]> {
  const raw: unknown[] = [];
  for (let page = 1; raw.length < RELEASES_DEPTH; page++) {
    const query = `per_page=${RELEASES_PER_PAGE}${page > 1 ? `&page=${page}` : ''}`;
    const got = await up.json(gh(`/repos/${repo}/releases?${query}`), who);
    if (!Array.isArray(got)) throw new UnreadableListing('the response is not a release list');
    raw.push(...got);
    if (got.length < RELEASES_PER_PAGE) break;
  }
  const out: GhRelease[] = [];
  for (const r of raw as Array<RawRelease | null>) {
    if (!r?.tag_name || r.draft || r.prerelease || !r.tag_name.startsWith(prefix)) continue;
    const version = r.tag_name.slice(prefix.length);
    if (!isStable(version)) continue;
    const digests = new Map<string, string>();
    for (const a of r.assets ?? [])
      if (a.name && a.digest?.startsWith('sha256:'))
        digests.set(a.name, a.digest.slice('sha256:'.length));
    out.push({
      version,
      publishedMs: r.published_at ? Date.parse(r.published_at) : null,
      digests,
    });
  }
  if (out.length > 0) return byNewest(out);
  return githubTags(up, repo, prefix, who, current);
}

async function githubTags(
  up: Upstream,
  repo: string,
  prefix: string,
  who: string,
  current: string | null
): Promise<GhRelease[]> {
  const tags = await up.json(gh(`/repos/${repo}/tags?per_page=100`), who);
  if (!Array.isArray(tags)) throw new UnreadableListing('the response is not a tag list');
  const found = (tags as Array<{ name?: string } | null>)
    .map((t) => t?.name ?? '')
    .filter((n) => n.startsWith(prefix) && isStable(n.slice(prefix.length)))
    .map((n) => ({ tag: n, version: n.slice(prefix.length) }));
  if (found.length === 0)
    throw new UnreadableListing(`no released tag starting with "${prefix}" in the newest 100`);
  const candidates = newerThan(byNewest(found), current).slice(0, 5);
  const out: GhRelease[] = [];
  for (const c of candidates) {
    const commit = (await up.json(
      gh(`/repos/${repo}/commits/${encodeURIComponent(c.tag)}`),
      who
    )) as { commit?: { committer?: { date?: string } } } | null;
    const date = commit?.commit?.committer?.date;
    out.push({
      version: c.version,
      publishedMs: date ? Date.parse(date) : null,
      digests: new Map(),
    });
  }
  return out;
}

// ---- other sources --------------------------------------------------------------------------

export interface Dated {
  version: string;
  publishedMs: number | null;
}

/** npm registry: every stable `x.y.z`, dated by the `time` map. */
export async function npmVersions(up: Upstream, pkg: string, who: string): Promise<Dated[]> {
  const doc = (await up.json(`${WK_NPM_REGISTRY}/${pkg.replace('/', '%2F')}`, who)) as {
    versions?: Record<string, unknown>;
    time?: Record<string, string>;
  } | null;
  if (!doc?.versions || !doc.time) throw new UnreadableListing(`${pkg}: no versions or time map`);
  return byNewest(
    Object.keys(doc.versions)
      .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
      .map((v) => ({
        version: v,
        publishedMs: doc.time?.[v] ? Date.parse(doc.time[v]) : null,
      }))
  );
}

/** PyPI: every stable release, dated by its earliest upload; a release whose files are all yanked is skipped. */
export async function pypiVersions(up: Upstream, pkg: string, who: string): Promise<Dated[]> {
  const doc = (await up.json(`https://pypi.org/pypi/${pkg}/json`, who)) as {
    releases?: Record<string, Array<{ upload_time_iso_8601?: string; yanked?: boolean }>>;
  } | null;
  if (!doc?.releases) throw new UnreadableListing(`${pkg}: no releases map`);
  const out: Dated[] = [];
  for (const [v, files] of Object.entries(doc.releases)) {
    if (!/^\d+(?:\.\d+)+$/.test(v)) continue;
    const live = files.filter((f) => !f.yanked && f.upload_time_iso_8601);
    if (live.length === 0) continue;
    const times = live.map((f) => Date.parse(f.upload_time_iso_8601 as string));
    out.push({ version: v, publishedMs: Math.min(...times) });
  }
  return byNewest(out);
}

/**
 * MSYS2 `msys` repository: the one version of binary package `pkg` it serves now, dated by when this repo first saw the index serve it (the later of the build
 * instant and the first-sight record, scripts/lib/pins/first-seen.ts: a package reaches the index days after its build).
 * The repository keeps only the current build, so the list has at most one entry; the package
 * archive publishes no digest beside it, and a `sha256:` site names its full URL so the driver
 * downloads and hashes it (the awscli path).
 */
export async function msys2Versions(
  up: Upstream,
  pkg: string,
  who: string,
  seen: { ledger: FirstSeenLedger; nowMs: number }
): Promise<Dated[]> {
  const doc = (await up.json(
    `https://packages.msys2.org/api/search?query=${encodeURIComponent(pkg)}&qtype=binpkg`,
    who
  )) as {
    results?: {
      exact?: {
        name?: string;
        version?: string;
        build_date?: number;
        repos?: string[];
      } | null;
    };
  } | null;
  const hit = doc?.results?.exact;
  // The search answers with the base package a binary was built from (libzstd -> zstd); every split
  // package of one base shares its version and build, and a wrong base cannot slip through, since
  // the sha256 step downloads `<pkg>-<version>-x86_64.pkg.tar.zst` and a version that is not pkg's
  // has no archive there.
  if (!hit?.repos?.includes('msys') || !hit.version)
    throw new UnreadableListing(`${pkg}: packages.msys2.org lists no msys package of that name`);
  if (!/^\d+(?:\.\d+)*-\d+$/.test(hit.version))
    throw new UnreadableListing(`${pkg}: version ${hit.version} is not <pkgver>-<pkgrel>`);
  return [
    {
      version: hit.version,
      publishedMs: indexedAtMs(
        seen.ledger,
        `msys2:${pkg}@${hit.version}`,
        typeof hit.build_date === 'number' ? hit.build_date * 1000 : null,
        seen.nowMs
      ),
    },
  ];
}

const ANDROID_REPO_BASE = 'https://dl.google.com/android/repository';

/**
 * The Android SDK repository (Google's repository2-3.xml): the released, non-preview versions of
 * one sdkmanager package family, newest first, each dated by the Last-Modified of its Linux archive.
 *
 *   cmdline-tools   the pinned value is the BUILD NUMBER in `commandlinetools-linux-<build>_latest.zip`,
 *                   because that is the file the installer downloads and hashes; the `cmdline-tools;N.0`
 *                   revision names it in sdkmanager.
 *   build-tools     the pinned value is the `X.Y.Z` of `build-tools;X.Y.Z`, the string `sdkmanager` installs.
 *
 * Only the `limit` newest candidates newer than `current` are dated (one HEAD each).
 */
export async function androidRepoVersions(
  up: Upstream,
  pkg: string,
  who: string,
  current: string | null,
  limit = 5
): Promise<Dated[]> {
  if (pkg !== 'cmdline-tools' && pkg !== 'build-tools')
    throw new UnreadableListing(`android-repo reads cmdline-tools and build-tools, not ${pkg}`);
  const xml = await up.text(`${ANDROID_REPO_BASE}/repository2-3.xml`, who);
  const found: Array<{ version: string; url: string }> = [];
  for (const m of xml.matchAll(/<remotePackage path="([^"]+)"[^>]*>([\s\S]*?)<\/remotePackage>/g)) {
    const [, id, body] = m;
    if (!id.startsWith(`${pkg};`) || id === `${pkg};latest` || /<preview>/.test(body)) continue;
    const urls = [...body.matchAll(/<url>([^<]+)<\/url>/g)].map((u) => u[1]);
    const linux = urls.find((u) => /linux/i.test(u) && u.endsWith('.zip'));
    if (!linux) continue;
    const version =
      pkg === 'cmdline-tools'
        ? /^commandlinetools-linux-(\d+)_latest\.zip$/.exec(linux)?.[1]
        : id.slice(pkg.length + 1);
    if (version && /^\d+(?:\.\d+)*$/.test(version)) found.push({ version, url: linux });
  }
  if (found.length === 0)
    throw new UnreadableListing(`repository2-3.xml lists no released ${pkg} package`);
  const candidates = newerThan(byNewest(found), current).slice(0, limit);
  const out: Dated[] = [];
  for (const c of candidates)
    out.push({
      version: c.version,
      publishedMs: await up.lastModified(`${ANDROID_REPO_BASE}/${c.url}`, who),
    });
  return out;
}

/** The Go module proxy escapes capitals as `!lower`. */
const escapeModule = (m: string): string => m.replace(/[A-Z]/g, (c) => `!${c.toLowerCase()}`);

/** Go proxy: stable `vX.Y.Z` module versions (no pre-release, no +incompatible), newest `limit` dated by `.info`. */
export async function goModuleVersions(
  up: Upstream,
  mod: string,
  who: string,
  current: string | null,
  limit = 5
): Promise<Dated[]> {
  const base = `https://proxy.golang.org/${escapeModule(mod)}/@v`;
  const list = await up.text(`${base}/list`, who);
  const versions = list
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^v\d+\.\d+\.\d+$/.test(l))
    .map((l) => ({ version: l.slice(1), tag: l }));
  if (versions.length === 0)
    throw new UnreadableListing(`${mod}: the proxy lists no stable version`);
  const out: Dated[] = [];
  for (const c of newerThan(byNewest(versions), current).slice(0, limit)) {
    const info = (await up.json(`${base}/${c.tag}.info`, who)) as {
      Time?: string;
    } | null;
    out.push({
      version: c.version,
      publishedMs: info?.Time ? Date.parse(info.Time) : null,
    });
  }
  return out;
}
