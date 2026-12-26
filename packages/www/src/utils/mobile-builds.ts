import { WK_RELEASES_ORIGIN } from '@rediacc/shared/config/well-known.generated';

/**
 * The unsigned mobile test builds the downloads page lists (PLAN-ai-security-fixes-mobile,
 * Design J7, box MO8).
 *
 * The two ci-mobile-*.yml workflows publish each build and a `<file>.sha256` beside it
 * (sha256sum format, `<hex>  <name>`) to `mobile/edge/` in the releases bucket through
 * rediacc_ci.deploy.upload_mobile_to_r2, whose ARTIFACTS tuple names the same three files
 * (a pytest holds the two lists equal). There is no shared manifest, so the Android and the
 * iOS workflow never overwrite each other.
 *
 * Unlike the CLI release fetch, a missing checksum does not fail the build: before the first
 * mobile publish nothing is on R2, and the page then says "not published yet" beside each
 * build instead of a hash. The fetch is memoised, so the pages of all locales share 3 requests.
 */
export const MOBILE_BUILDS_BASE = `${WK_RELEASES_ORIGIN}/mobile/edge`;

export const MOBILE_BUILDS = [
  { id: 'androidApk', file: 'rediacc-android-debug.apk' },
  { id: 'androidAab', file: 'rediacc-android-unsigned.aab' },
  { id: 'iosSimulator', file: 'rediacc-ios-simulator.zip' },
] as const;

export type MobileBuildId = (typeof MOBILE_BUILDS)[number]['id'];

export interface MobileBuild {
  id: MobileBuildId;
  file: string;
  url: string;
  checksumUrl: string;
  sha256: string | null;
}

const SHA256_LINE = /^([0-9a-f]{64}) {2}(\S+)\s*$/;

/** The hex digest of a sha256sum line naming `file`, or null for anything else. */
export function parseChecksum(body: string, file: string): string | null {
  const match = SHA256_LINE.exec(body.trim());
  if (match === null || match[2] !== file) return null;
  return match[1];
}

async function fetchChecksum(url: string, file: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (response.status === 404) return null;
    if (!response.ok) {
      console.error(`mobile-builds: ${url} responded ${response.status} ${response.statusText}`);
      return null;
    }
    const sha = parseChecksum(await response.text(), file);
    if (sha === null) console.error(`mobile-builds: ${url} is not a sha256sum line for ${file}`);
    return sha;
  } catch (error) {
    console.error(`mobile-builds: fetching ${url} failed:`, error);
    return null;
  }
}

let inflight: Promise<MobileBuild[]> | undefined;

export function fetchMobileBuilds(): Promise<MobileBuild[]> {
  inflight ??= Promise.all(
    MOBILE_BUILDS.map(async ({ id, file }) => {
      const url = `${MOBILE_BUILDS_BASE}/${file}`;
      const checksumUrl = `${url}.sha256`;
      return { id, file, url, checksumUrl, sha256: await fetchChecksum(checksumUrl, file) };
    })
  );
  return inflight;
}
