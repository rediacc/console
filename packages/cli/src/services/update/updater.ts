import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { get as httpGet, type IncomingMessage } from 'node:http';
import { get as httpsGet } from 'node:https';
import { dirname, join } from 'node:path';
import { UPDATE_DEFAULTS } from '@rediacc/shared/config/defaults';
import { WK_RELEASES_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import type { CliConsentTextName } from '@rediacc/shared/legal';
import type { ReleaseChannel } from '@rediacc/shared/update/types';
import { compareVersions } from '@rediacc/shared/utils';
import { consentText } from '../../i18n/consent.js';
import { type UpdateManifest } from '../../types/index.js';
import { debugLog } from '../../utils/debug.js';
import {
  acquireUpdateLock,
  getOldBinaryPath,
  getPlatformKey,
  isSEA,
  isUpdateDisabled,
  STAGED_UPDATE_DIR,
} from '../../utils/platform.js';
import { VERSION } from '../../version.js';
import { readAccountPointer } from '../account/account-pointer.js';
import { telemetryService } from '../telemetry/telemetry.js';
import {
  bytesToFetch,
  DELTA_FORMAT_VERSION,
  type DeltaIndex,
  matchBlocks,
  reconstruct,
  remoteRanges,
} from './delta.js';
import { ManifestSignatureError, verifiedManifest } from './manifest-signature.js';
import { getStagedBinaryPath, readUpdateState, writeUpdateState } from './update-state.js';

const DEFAULT_MANIFEST_BASE_URL = `${WK_RELEASES_ORIGIN}/cli`;
const CHECK_TIMEOUT_MS = 3000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_REDIRECTS = 5;

/** Resolve the releases base URL from the active config or default. */
export function getReleasesBaseUrl(): string {
  const releasesUrl = readAccountPointer().releasesUrl;
  if (releasesUrl) return `${releasesUrl.replace(/\/+$/, '')}/cli`;
  return DEFAULT_MANIFEST_BASE_URL;
}

/** Resolve the active release channel from env, config, or default. */
export function resolveChannel(): ReleaseChannel {
  return (
    process.env.REDIACC_UPDATE_CHANNEL ??
    readAccountPointer().updateChannel ??
    UPDATE_DEFAULTS.CHANNEL
  );
}

/** Get the manifest URL for a given channel. */
export function getManifestUrl(channel?: ReleaseChannel): string {
  const ch = channel ?? resolveChannel();
  return `${getReleasesBaseUrl()}/${ch}/manifest.json`;
}

/** A release host that refuses the country the request comes from. The message is the text the user reads. */
class DownloadRefusedError extends Error {
  constructor(public readonly textName: CliConsentTextName) {
    super(consentText(textName));
  }
}

/** The error of a download that was not answered with 200. Only 451 is the refusal of a country; a 403 has many reasons. */
function httpError(status: number | undefined): Error {
  if (status === 451) return new DownloadRefusedError('cliUpdateClosedPlace');
  return new Error(`HTTP ${status}`);
}

export interface UpdateCheckResult {
  /** The text of a refusal the user must see. Every other failed check stays silent. */
  refusal?: string;
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseNotesUrl?: string;
  manifest?: UpdateManifest;
  /** Text key of the reason when a release manifest arrived and its signature did not hold. */
  refused?: string;
}

export interface UpdateResult {
  success: boolean;
  fromVersion: string;
  toVersion: string;
  /** The i18n key of the failure, or the message of an error that has none. */
  error?: string;
  /** The text of a refusal; it stands in the place of `error`. */
  refusal?: string;
}

/**
 * Select the appropriate HTTP getter for the URL scheme.
 */
function getHttpGetter(url: string) {
  return url.startsWith('https://') ? httpsGet : httpGet;
}

/**
 * Where a redirect leads, or a throw for one that is not followed: a target that is not https, or one
 * hop too many. `followed` counts the redirects already taken to reach `from`.
 */
function redirectTarget(from: string, location: string, followed: number): string {
  if (followed >= MAX_REDIRECTS) throw new Error(`More than ${MAX_REDIRECTS} redirects`);
  const target = new URL(location, from);
  if (target.protocol !== 'https:') {
    throw new Error(`Refused a redirect that is not https: ${target.href}`);
  }
  return target.href;
}

/**
 * The request that answers a redirect, or null when `res` is none. `again` repeats the request at the new
 * place with the raised count.
 */
function followRedirect<T>(
  url: string,
  res: IncomingMessage,
  followed: number,
  again: (target: string, followed: number) => Promise<T>
): Promise<T> | null {
  const { statusCode = 0, headers } = res;
  if (statusCode < 300 || statusCode >= 400 || !headers.location) return null;
  res.resume();
  try {
    return again(redirectTarget(url, headers.location, followed), followed + 1);
  } catch (err) {
    return Promise.reject(err);
  }
}

/**
 * Make an HTTP request and collect response body as a Buffer.
 * Handles redirects, status codes, and timeouts.
 */
function httpRequestBuffer(url: string, timeoutMs: number, followed = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const getter = getHttpGetter(url);
    const req = getter(url, { headers: { 'User-Agent': `rdc/${VERSION}` } }, (res) => {
      const next = followRedirect(url, res, followed, (target, count) =>
        httpRequestBuffer(target, timeoutMs, count)
      );
      if (next !== null) {
        next.then(resolve, reject);
        return;
      }

      if (res.statusCode !== 200) {
        reject(httpError(res.statusCode));
        return;
      }

      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });

    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

/**
 * Fetch raw text from a URL with a timeout.
 */
async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const buffer = await httpRequestBuffer(url, timeoutMs);
  return buffer.toString('utf-8');
}

/**
 * Fetch JSON from a URL with a timeout.
 */
async function fetchJson<T>(url: string, timeoutMs: number): Promise<T> {
  const text = await fetchText(url, timeoutMs);
  return JSON.parse(text) as T;
}

/**
 * Download a binary file from a URL to a local path with progress callback.
 */
export function downloadFile(
  url: string,
  destPath: string,
  onProgress?: (downloaded: number, total: number) => void
): Promise<void> {
  return downloadFollowing(url, destPath, onProgress, 0);
}

function downloadFollowing(
  url: string,
  destPath: string,
  onProgress: ((downloaded: number, total: number) => void) | undefined,
  followed: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const getter = getHttpGetter(url);
    const req = getter(url, { headers: { 'User-Agent': `rdc/${VERSION}` } }, (res) => {
      const next = followRedirect(url, res, followed, (target, count) =>
        downloadFollowing(target, destPath, onProgress, count)
      );
      if (next !== null) {
        next.then(resolve, reject);
        return;
      }

      if (res.statusCode !== 200) {
        reject(httpError(res.statusCode));
        return;
      }

      const contentLength = res.headers['content-length'];
      const total = contentLength ? Number.parseInt(contentLength, 10) : 0;
      let downloaded = 0;

      const writeStream = fs.open(destPath, 'w', 0o755).then(async (fh) => {
        try {
          for await (const chunk of res) {
            await fh.write(chunk as Buffer);
            downloaded += (chunk as Buffer).length;
            onProgress?.(downloaded, total);
          }
        } finally {
          await fh.close();
        }
      });

      writeStream.then(resolve, reject);
    });

    req.on('error', reject);
    req.setTimeout(DOWNLOAD_TIMEOUT_MS, () => {
      req.destroy();
      reject(new Error('Download timeout'));
    });
  });
}

/**
 * Compute SHA256 hash of a file.
 */
export async function computeSha256(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  const content = await fs.readFile(filePath);
  hash.update(content);
  return hash.digest('hex');
}

// Re-export for backward compatibility with existing imports
export { compareVersions };

/**
 * Fetch the update manifest from the primary manifest URL. A signed manifest is verified, and only its
 * signed payload is returned.
 */
export async function fetchManifest(
  timeoutMs: number = CHECK_TIMEOUT_MS,
  channel?: ReleaseChannel
): Promise<UpdateManifest> {
  return await verifiedManifest(await fetchJson<unknown>(getManifestUrl(channel), timeoutMs));
}

/**
 * Check for available updates (non-blocking, never throws).
 */
export async function checkForUpdate(): Promise<UpdateCheckResult> {
  const result: UpdateCheckResult = {
    updateAvailable: false,
    currentVersion: VERSION,
  };

  if (isUpdateDisabled()) {
    return result;
  }

  try {
    const manifest = await fetchManifest(CHECK_TIMEOUT_MS);
    result.latestVersion = manifest.version;
    result.releaseNotesUrl = manifest.releaseNotesUrl;
    result.manifest = manifest;
    result.updateAvailable = compareVersions(VERSION, manifest.version) < 0;
  } catch (err) {
    // Still silent to the USER, a background update check must never interfere with CLI operation, and that part was always right.
    //
    // But it was silent to US as well, and that is new harm. compareVersions now throws on a malformed version instead of quietly returning 0 ("equal"), so a manifest advertising a broken version used to leave every client reporting "up to date" forever, and now throws into a bare catch and leaves them reporting exactly the same thing. Same outcome, still invisible from both
    // directions.
    //
    // Debug-only, so the user's experience is unchanged, but a broken manifest stops being undiagnosable.
    if (err instanceof DownloadRefusedError) result.refusal = err.message;
    // A refused signature is the exception: it is told apart, so `rdc update` never answers it with "up to date".
    if (err instanceof ManifestSignatureError) result.refused = err.message;
    debugLog(`update check failed: ${err instanceof Error ? err.message : String(err)}`, 'update');
  }

  return result;
}

/**
 * Thrown when binary replacement fails because the executable is locked (EBUSY/EPERM/ETXTBSY).
 * The downloaded binary has been staged for application on next launch.
 */
class BinaryBusyError extends Error {
  constructor(public readonly stagedVersion: string) {
    super('commands.update.errors.binaryBusy');
  }
}

/**
 * Stage an already-downloaded binary for application on next launch.
 * Used as fallback when direct replacement fails (binary locked).
 */
async function stageDownloadedBinary(
  tempPath: string,
  sha256: string,
  version: string,
  platformKey: string,
  releaseNotesUrl?: string
): Promise<void> {
  await fs.mkdir(STAGED_UPDATE_DIR, { recursive: true });
  const stagedPath = getStagedBinaryPath(version);
  await fs.rename(tempPath, stagedPath);
  if (process.platform !== 'win32') {
    await fs.chmod(stagedPath, 0o755);
  }

  const state = await readUpdateState();
  state.pendingUpdate = {
    version,
    stagedPath,
    sha256,
    platformKey,
    downloadedAt: new Date().toISOString(),
    releaseNotesUrl,
  };
  await writeUpdateState(state);
}

/**
 * Download, verify checksum, and atomically replace the current binary.
 */
/** URL of the block index published beside a release binary. */
function getDeltaIndexUrl(binaryUrl: string): string {
  return `${binaryUrl}.delta.json`;
}

/** Fetch a byte range, insisting on a real 206 so a server that ignores Range
 *  cannot silently hand back the whole file and corrupt the assembly. */
function fetchByteRange(url: string, start: number, end: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const getter = getHttpGetter(url);
    const req = getter(
      url,
      {
        headers: { 'User-Agent': `rdc/${VERSION}`, Range: `bytes=${start}-${end - 1}` },
      },
      (res) => {
        if (res.statusCode !== 206) {
          res.resume();
          reject(new Error(`delta: expected 206 for a range request, got ${res.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c as Buffer));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.setTimeout(DOWNLOAD_TIMEOUT_MS, () =>
      req.destroy(new Error('delta: range request timeout'))
    );
  });
}

/**
 * Attempt to assemble the new binary from the running one plus fetched ranges.
 *
 * Returns true when tempPath now holds a fully assembled candidate, false when
 * the caller should fall back to a plain download. Never throws for an expected
 * condition (no index, no range support): a delta is an optimisation, and the
 * update must still succeed without it.
 */
async function tryDeltaDownload(
  binaryUrl: string,
  tempPath: string,
  onProgress?: (downloaded: number, total: number) => void
): Promise<boolean> {
  try {
    const index = await fetchJson<DeltaIndex>(getDeltaIndexUrl(binaryUrl), CHECK_TIMEOUT_MS);
    if (
      index.formatVersion !== DELTA_FORMAT_VERSION ||
      !Array.isArray(index.blocks) ||
      index.blocks.length === 0
    ) {
      return false;
    }

    const current = await fs.readFile(process.execPath);
    const sources = matchBlocks(index, current);
    const ranges = remoteRanges(index, sources);
    const needed = bytesToFetch(ranges);

    // If almost nothing matched, the delta path only adds a round trip.
    if (needed > index.totalSize * 0.9) return false;

    let done = 0;
    const assembled = await reconstruct(index, current, sources, async (start, end) => {
      const buf = await fetchByteRange(binaryUrl, start, end);
      done += buf.length;
      onProgress?.(done, needed);
      return buf;
    });

    await fs.writeFile(tempPath, assembled);
    return true;
  } catch {
    // Any failure at all: fall back to the full download.
    await fs.unlink(tempPath).catch(() => {});
    return false;
  }
}

async function downloadVerifyAndReplace(
  binaryUrl: string,
  expectedSha256: string,
  stagingInfo: { version: string; platformKey: string; releaseNotesUrl?: string },
  onProgress?: (downloaded: number, total: number) => void
): Promise<void> {
  const execPath = process.execPath;
  const execDir = dirname(execPath);
  const tempPath = join(execDir, `.rdc-update-${Date.now()}.tmp`);

  try {
    // Try a delta update first: most of a release is embedded third-party payload that did not change since the running binary was built, so the blocks holding it can be reused from disk instead of re-downloaded. Any problem at all, no index published, no range support, a short read, falls through to the full download, and either way the checksum below is what actually decides
    // whether the result is acceptable.
    const viaDelta = await tryDeltaDownload(binaryUrl, tempPath, onProgress);
    if (!viaDelta) {
      await downloadFile(binaryUrl, tempPath, onProgress);
    }

    // Verify SHA256 checksum
    const actualHash = await computeSha256(tempPath);
    if (actualHash !== expectedSha256) {
      throw new Error('commands.update.errors.checksumMismatch');
    }

    // Self-replace: rename current -> .old, rename new -> current
    const oldPath = getOldBinaryPath();
    await fs.unlink(oldPath).catch(() => {});
    await fs.rename(execPath, oldPath);
    try {
      await fs.rename(tempPath, execPath);
    } catch (renameErr) {
      // Rollback: restore old binary so CLI isn't broken
      await fs.rename(oldPath, execPath).catch(() => {});
      throw renameErr;
    }

    // Set executable permission (no-op on Windows)
    if (process.platform !== 'win32') {
      await fs.chmod(execPath, 0o755);
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EBUSY' || code === 'EPERM' || code === 'ETXTBSY') {
      // Binary is locked, stage for next launch instead
      await stageDownloadedBinary(
        tempPath,
        expectedSha256,
        stagingInfo.version,
        stagingInfo.platformKey,
        stagingInfo.releaseNotesUrl
      );
      throw new BinaryBusyError(stagingInfo.version);
    }
    await fs.unlink(tempPath).catch(() => {});
    throw err;
  }
}

/**
 * Create an error UpdateResult.
 */
function errorResult(error: string, toVersion: string = VERSION): UpdateResult {
  return { success: false, fromVersion: VERSION, toVersion, error };
}

/**
 * Handle caught errors during update, return appropriate UpdateResult.
 */
function handleUpdateError(err: unknown): UpdateResult {
  if (err instanceof BinaryBusyError) {
    telemetryService.trackEvent('update.manual.staged', { version: err.stagedVersion });
    return {
      success: true,
      fromVersion: VERSION,
      toVersion: err.stagedVersion,
      error: 'commands.update.errors.binaryBusy',
    };
  }
  if (err instanceof DownloadRefusedError) {
    telemetryService.trackEvent('update.manual.failed', { error: err.textName });
    return { success: false, fromVersion: VERSION, toVersion: VERSION, refusal: err.message };
  }
  const message = err instanceof Error ? err.message : 'commands.update.errors.unknown';
  telemetryService.trackEvent('update.manual.failed', { error: message });
  return errorResult(message);
}

/**
 * Perform the self-update.
 */
export async function performUpdate(
  options: { force?: boolean; onProgress?: (downloaded: number, total: number) => void } = {}
): Promise<UpdateResult> {
  const { force = false, onProgress } = options;

  if (!isSEA()) return errorResult('commands.update.errors.notSEA');

  const platformKey = getPlatformKey();
  if (!platformKey) return errorResult('commands.update.errors.unsupportedPlatform');

  const releaseLock = await acquireUpdateLock({ waitMs: 3000 });
  if (!releaseLock) {
    telemetryService.trackEvent('update.lock.contention');
    return errorResult('commands.update.errors.lockFailed');
  }

  try {
    const manifest = await fetchManifest(10_000);

    if (!force && compareVersions(VERSION, manifest.version) >= 0) {
      return {
        success: true,
        fromVersion: VERSION,
        toVersion: VERSION,
      };
    }

    const binaryInfo = manifest.binaries[platformKey];
    if (!binaryInfo) return errorResult('commands.update.errors.noBinary', manifest.version);
    if (!binaryInfo.sha256)
      return errorResult('commands.update.errors.noChecksum', manifest.version);

    await downloadVerifyAndReplace(
      binaryInfo.url,
      binaryInfo.sha256,
      { version: manifest.version, platformKey, releaseNotesUrl: manifest.releaseNotesUrl },
      onProgress
    );

    telemetryService.trackEvent('update.manual.success', { from: VERSION, to: manifest.version });
    return { success: true, fromVersion: VERSION, toVersion: manifest.version };
  } catch (err) {
    return handleUpdateError(err);
  } finally {
    await releaseLock();
  }
}
