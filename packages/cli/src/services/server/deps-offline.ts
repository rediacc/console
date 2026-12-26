/**
 * The live halves of the `ServerDeps` the air-gapped flow adds: local programs with captured
 * output, file hashing, the CLI's own renet binary, and a file copy to the machine.
 */

import { spawn } from 'node:child_process';
import { createHash, type Hash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { t } from '../../i18n/index.js';
import { configService } from '../config/config-resources.js';
import {
  computeSha256,
  getEmbeddedMetadata,
  getEmbeddedRenetBinary,
  isSEA,
} from '../core/embedded-assets.js';
import { machineConnections } from '../machine/machine-connection.js';
import { getReleasesBaseUrl } from '../update/updater.js';
import { ServerError } from './box.js';
import type { ProcResult, ReleaseHost, ServerDeps } from './types.js';

type OfflineDeps = Pick<
  ServerDeps,
  'localOut' | 'sha256File' | 'makeDir' | 'renetAsset' | 'uploadFile' | 'release'
>;

function localOut(command: string, args: string[]): Promise<ProcResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });
    child.on('error', (error) => resolve({ code: 127, stdout, stderr: error.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/** This CLI's linux renet: the SEA's embedded asset, or `renet-linux-<arch>` beside the configured renet in a dev tree. */
async function renetBytes(arch: 'amd64' | 'arm64'): Promise<{ data: Buffer; version: string }> {
  if (isSEA()) {
    return { data: getEmbeddedRenetBinary('linux', arch), version: getEmbeddedMetadata().version };
  }
  const configured = (await configService.getLocalConfig()).renetPath;
  const beside =
    configured && isAbsolute(configured) ? join(dirname(configured), `renet-linux-${arch}`) : '';
  try {
    return { data: await readFile(beside), version: 'dev' };
  } catch {
    throw new ServerError(t('commands.server.bundle.errors.noRenetAsset', { arch }));
  }
}

async function renetAsset(
  arch: 'amd64' | 'arm64',
  dest?: string
): Promise<{ sha256: string; version: string }> {
  const { data, version } = await renetBytes(arch);
  if (dest) await writeFile(dest, data, { mode: 0o755 });
  return { sha256: computeSha256(data), version };
}

async function uploadFile(machine: string, local: string, remote: string): Promise<void> {
  const lease = await machineConnections.acquire(machine);
  try {
    await lease.sftp.writeFile(remote, await readFile(local));
  } finally {
    lease.release();
  }
}

const RELEASE_TIMEOUT_MS = 600_000;

async function releaseGet(url: string, headers?: Record<string, string>): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(RELEASE_TIMEOUT_MS) });
  } catch (error) {
    throw new ServerError(
      t('commands.server.bundle.errors.cliDownloadFailed', {
        url,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
  if (!response.ok || !response.body) {
    throw new ServerError(
      t('commands.server.bundle.errors.cliDownloadFailed', {
        url,
        reason: `HTTP ${response.status}`,
      })
    );
  }
  return response;
}

async function sizeOf(path: string): Promise<number> {
  return (await stat(path).catch(() => undefined))?.size ?? 0;
}

/** Feed the bytes already in `dest` to `hash` when the pass resumes; how many there are. */
async function hashPartial(hash: Hash, dest: string, resume: boolean): Promise<number> {
  const have = resume ? await sizeOf(dest) : 0;
  if (have > 0) for await (const chunk of createReadStream(dest)) hash.update(chunk as Buffer);
  return have;
}

/** Stream the body into `dest`, hashing it as it lands. */
async function writeHashed(
  response: Response,
  url: string,
  dest: string,
  hash: Hash,
  flags: 'a' | 'w'
): Promise<void> {
  const sink = new Transform({
    transform(chunk: Buffer, _enc, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(response.body as WebReadableStream),
      sink,
      createWriteStream(dest, { flags })
    );
  } catch (error) {
    // A partial file stays for the next run to continue; the failure itself is the host's.
    throw new ServerError(
      t('commands.server.bundle.errors.cliDownloadFailed', {
        url,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/** One pass of `downloadResume`: the bytes already in `dest` are hashed, the rest is requested with `Range` and hashed as it lands. */
async function streamInto(url: string, dest: string, resume: boolean): Promise<string> {
  const hash = createHash('sha256');
  const have = await hashPartial(hash, dest, resume);
  const response = await releaseGet(url, have > 0 ? { Range: `bytes=${have}-` } : undefined);
  if (have > 0 && response.status !== 206) {
    // The host ignored the range and sent the whole body: start the hash and the file over.
    await response.body?.cancel();
    return streamInto(url, dest, false);
  }
  await writeHashed(response, url, dest, hash, resume && response.status === 206 ? 'a' : 'w');
  return hash.digest('hex');
}

/** The live release host; exported so a test can drive its real fetch and stream path. */
export const release: ReleaseHost = {
  baseUrl: () => getReleasesBaseUrl(),
  fetchText: async (url) => (await releaseGet(url)).text(),
  downloadResume: async (url, dest, expectedSha256, expectedBytes) => {
    const have = await sizeOf(dest);
    if (have > 0) {
      // A file already complete is kept as it is: a range request past its end would answer 416.
      if ((await sha256File(dest)) === expectedSha256) return expectedSha256;
      if (have >= expectedBytes) await rm(dest, { force: true });
    }
    const resumed = await streamInto(url, dest, true);
    if (resumed === expectedSha256) return resumed;
    // A corrupt partial would fail every run: the second pass starts from the first byte.
    await rm(dest, { force: true });
    return streamInto(url, dest, false);
  },
  download: async (url, dest, mode = 0o755) => {
    const response = await releaseGet(url);
    // `releaseGet` refuses a response without a body.
    try {
      await pipeline(
        Readable.fromWeb(response.body as WebReadableStream),
        createWriteStream(dest, { mode })
      );
    } catch (error) {
      // A body that fails mid-stream leaves a partial file, which must not stay in the bundle directory.
      await rm(dest, { force: true });
      throw new ServerError(
        t('commands.server.bundle.errors.cliDownloadFailed', {
          url,
          reason: error instanceof Error ? error.message : String(error),
        })
      );
    }
  },
};

export const offlineDeps: OfflineDeps = {
  localOut,
  sha256File,
  makeDir: async (path) => {
    await mkdir(path, { recursive: true });
  },
  renetAsset,
  uploadFile,
  release,
};
