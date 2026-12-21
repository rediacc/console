import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Which H.264 encoder a tutorial render uses, read from the shared contract
 * `.ci/media/encoder.json` (the solution-video pipeline reads the same file).
 *
 *   MEDIA_VIDEO_ENCODER=nvenc (default)  h264_nvenc, ONLY while this process holds the
 *       GPU lease that narration takes (private/generative tutorial_tts/gpu_lock.py).
 *       The lease is tried non-blocking: when narration holds the card, the render uses
 *       qsv at once instead of queueing behind a synthesis.
 *   MEDIA_VIDEO_ENCODER=qsv   h264_qsv on the Intel iGPU; takes no lease.
 *   MEDIA_VIDEO_ENCODER=cpu   libx264.
 * A missing encoder (no NVENC build, no iGPU) falls down the contract's chain to cpu.
 *
 * ONE ENCODER PER PROCESS, AND THE LEASE IS HELD FOR THE PROCESS LIFETIME. A tutorial is
 * many segments concatenated with `-c copy`, and an mp4 carries ONE avcC (SPS/PPS) for
 * the whole track. Segments from two different encoders concatenated that way decode
 * with the wrong parameter sets, so the choice is made at the first encode and never
 * changes. Holding the lease per ffmpeg call instead would let narration take the card
 * between two segments and force a mid-render switch. One render is one (tutorial,
 * language) pair (`.ci/media/pool.sh`), so narration waits at most one render.
 *
 * THE LEASE IS THE SAME KERNEL LOCK generative uses: flock(2) on
 * $MEDIA_GPU_LOCK_FILE (default /var/tmp/rediacc-gpu/rediacc-gpu.lock), taken by a
 * flock(1) child that blocks reading stdin, as lib/seg-lock.ts does. When this process
 * dies the pipe closes, the child exits and the kernel drops the lock. The child writes
 * generative's identity line (pid= host= label= since= argv=) so a waiting narration
 * prints who holds the card.
 *
 * RDC_TUTORIAL_HWENC is a deprecated alias for one release: 1 -> nvenc, 0 -> cpu, with a
 * deprecation line on stderr. MEDIA_VIDEO_ENCODER wins when both are set.
 */

export type VideoEncoderName = 'nvenc' | 'qsv' | 'cpu';
const FALLBACK_ENCODER: VideoEncoderName = 'cpu';
const DEFAULT_LEASE_LABEL = 'tutorial-render';
export const ENCODER_NAMES: readonly VideoEncoderName[] = ['nvenc', 'qsv', 'cpu'] as const;

export interface EncoderSpec {
  codec: string;
  args: string[];
  pixFmt: string;
  device?: { env: string; default: string; discoverDriver: string };
}

export interface EncoderContract {
  env: string;
  default: VideoEncoderName;
  fallback: Record<VideoEncoderName, VideoEncoderName[]>;
  gpuLock: { env: string; default: string };
  encoders: Record<VideoEncoderName, EncoderSpec>;
  deprecatedAliases: Record<string, Record<string, VideoEncoderName>>;
}

export const ENCODER_CONTRACT_PATH = fileURLToPath(
  new URL('../../../../.ci/media/encoder.json', import.meta.url)
);

export function loadEncoderContract(file = ENCODER_CONTRACT_PATH): EncoderContract {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<EncoderContract>;
  for (const name of ENCODER_NAMES) {
    if (!raw.encoders?.[name] || !raw.fallback?.[name]) {
      throw new Error(`${file}: encoder "${name}" is missing from encoders or fallback`);
    }
  }
  if (!raw.default || !ENCODER_NAMES.includes(raw.default)) {
    throw new Error(`${file}: default "${String(raw.default)}" is not one of ${ENCODER_NAMES}`);
  }
  return raw as EncoderContract;
}

type Env = Record<string, string | undefined>;

/**
 * Every variable this module reads, each spelled out literally so the environment
 * registry (`check:ci-env-registry`) sees the reader. The names are the contract's; a
 * unit test holds the two lists equal.
 */
export function encoderEnv(): Env {
  return {
    MEDIA_VIDEO_ENCODER: process.env.MEDIA_VIDEO_ENCODER,
    RDC_TUTORIAL_HWENC: process.env.RDC_TUTORIAL_HWENC,
    MEDIA_QSV_DEVICE: process.env.MEDIA_QSV_DEVICE,
    MEDIA_GPU_LOCK_FILE: process.env.MEDIA_GPU_LOCK_FILE,
  };
}

/** The requested encoder: the contract's switch, else a deprecated alias, else the default. Unknown values throw. */
export function requestedEncoder(
  contract: EncoderContract,
  env: Env,
  warn: (line: string) => void
): VideoEncoderName {
  for (const [alias, map] of Object.entries(contract.deprecatedAliases)) {
    const value = env[alias];
    if (value === undefined || value === '') continue;
    warn(
      `[video-encoder] ${alias} is deprecated and will be removed; use ${contract.env}=` +
        `${ENCODER_NAMES.join('|')} (see .ci/media/encoder.json)`
    );
    if (!(env[contract.env] ?? '').trim()) {
      return map[value] ?? map['0'] ?? FALLBACK_ENCODER;
    }
  }
  const value = (env[contract.env] ?? '').trim().toLowerCase();
  if (!value) return contract.default;
  if (!(ENCODER_NAMES as readonly string[]).includes(value)) {
    throw new Error(`${contract.env}=${value}; expected one of ${ENCODER_NAMES.join(', ')}`);
  }
  return value as VideoEncoderName;
}

export type LeaseAttempt = { held: true; release: () => void } | { held: false; why: string };

export interface EncoderProbes {
  /** ffmpeg lists the encoder and a one-frame encode succeeds. */
  works: (name: VideoEncoderName) => boolean;
  /** Take the GPU lease non-blocking for the rest of the process. */
  takeGpuLease: () => LeaseAttempt;
}

export interface EncoderChoice {
  encoder: VideoEncoderName;
  requested: VideoEncoderName;
  /** One line per encoder that was skipped, in chain order. */
  skipped: string[];
  /** Release the GPU lease (nvenc only). Called at process exit otherwise. */
  release: () => void;
}

/**
 * Walk the contract's chain for `requested`. nvenc needs the lease FIRST (the one-frame
 * probe already touches the card), then a working encoder; a lease taken for an nvenc
 * that then fails its probe is released before moving on.
 */
export function chooseEncoder(
  contract: EncoderContract,
  requested: VideoEncoderName,
  probes: EncoderProbes
): EncoderChoice {
  const skipped: string[] = [];
  for (const name of contract.fallback[requested]) {
    if (name === 'nvenc') {
      const lease = probes.takeGpuLease();
      if (!lease.held) {
        skipped.push(`nvenc: GPU lease busy or unavailable (${lease.why})`);
        continue;
      }
      if (!probes.works('nvenc')) {
        lease.release();
        skipped.push('nvenc: h264_nvenc unavailable or failed a one-frame encode');
        continue;
      }
      return { encoder: 'nvenc', requested, skipped, release: lease.release };
    }
    if (name === 'cpu' || probes.works(name)) {
      return { encoder: name, requested, skipped, release: () => {} };
    }
    skipped.push(
      `${name}: ${contract.encoders[name].codec} unavailable or failed a one-frame encode`
    );
  }
  // Every chain ends in cpu, so this is reachable only from a malformed contract.
  throw new Error(`no usable encoder in the chain for ${requested}: ${skipped.join('; ')}`);
}

/** The Intel render node: the env override, else the contract default if present, else the first node driven by i915/xe. */
export function qsvDevice(
  spec: EncoderSpec,
  env: Env,
  fs: {
    exists: (p: string) => boolean;
    renderNodes: () => string[];
    driverOf: (node: string) => string | null;
  }
): string {
  const device = spec.device;
  if (!device) return '/dev/dri/renderD128';
  const override = (env[device.env] ?? '').trim();
  if (override) return override;
  if (fs.exists(device.default)) return device.default;
  const drivers = device.discoverDriver.split(/\s+/).filter(Boolean);
  for (const node of fs.renderNodes()) {
    const driver = fs.driverOf(node);
    if (driver && drivers.includes(driver)) return `/dev/dri/${node}`;
  }
  return device.default;
}

export interface EncoderPlan {
  encoder: VideoEncoderName;
  /** Global options; must precede the first `-i`. */
  globalArgs: string[];
  /** Everything from `-c:v` on, including the pixel format. */
  codecArgs: string[];
}

export function encoderPlan(
  contract: EncoderContract,
  name: VideoEncoderName,
  device: string
): EncoderPlan {
  const spec = contract.encoders[name];
  const globalArgs =
    name === 'qsv' ? ['-init_hw_device', `vaapi=va:${device}`, '-init_hw_device', 'qsv=qs@va'] : [];
  return {
    encoder: name,
    globalArgs,
    codecArgs: ['-c:v', spec.codec, ...spec.args, '-pix_fmt', spec.pixFmt],
  };
}

// ── the real probes ────────────────────────────────────────────────────────

const LEASE_WAIT_MS = 3000;

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function gpuLockFile(contract: EncoderContract, env: Env = encoderEnv()): string {
  return (env[contract.gpuLock.env] ?? '').trim() || contract.gpuLock.default;
}

function readHolder(lockFile: string): string {
  try {
    return readFileSync(lockFile, 'utf8').trim() || '(holder wrote no identity)';
  } catch {
    return '(holder identity unreadable)';
  }
}

/**
 * flock -n on `lockFile`, held by a child for as long as this process lives. Synchronous,
 * because every encode in ffmpeg-video.ts is: a quick `flock -n ... true` says busy at
 * once, otherwise the holder child is started and its identity line (with a nonce) is
 * awaited in the lock file, which proves it holds the lock rather than having lost a race.
 */
export function takeGpuLease(lockFile: string, label: string): LeaseAttempt {
  try {
    mkdirSync(path.dirname(lockFile), { recursive: true });
    if (!existsSync(lockFile)) {
      closeSync(openSync(lockFile, 'a'));
      // Whoever narrates on this box must be able to take the same lease (run-in-tts.sh).
      chmodSync(lockFile, 0o666);
    }
  } catch (err) {
    return { held: false, why: `cannot create ${lockFile}: ${String(err)}` };
  }
  const probe = spawnSync('flock', ['-n', '-E', '75', lockFile, 'true'], { stdio: 'ignore' });
  if (probe.status === 75) return { held: false, why: `held by ${readHolder(lockFile)}` };
  if (probe.status !== 0) return { held: false, why: 'flock(1) is not available' };

  const nonce = randomBytes(4).toString('hex');
  const since = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const identity =
    `pid=${process.pid} host=${hostname()} label=${label}#${nonce} since=${since} ` +
    `argv=${process.argv.slice(1, 4).join(' ')}`;
  const child: ChildProcess = spawn(
    'flock',
    [
      '-n',
      '-E',
      '75',
      lockFile,
      'sh',
      '-c',
      'printf "%s\\n" "$1" > "$2" && exec cat >/dev/null',
      'sh',
      identity,
      lockFile,
    ],
    { stdio: ['pipe', 'ignore', 'ignore'] }
  );
  const release = (): void => {
    child.stdin?.destroy();
    child.kill();
  };
  const deadline = Date.now() + LEASE_WAIT_MS;
  while (Date.now() < deadline) {
    if (readHolder(lockFile) === identity) {
      child.unref();
      (child.stdin as unknown as { unref?: () => void } | null)?.unref?.();
      process.once('exit', release);
      return { held: true, release };
    }
    sleepSync(20);
  }
  release();
  return { held: false, why: `lost the race, held by ${readHolder(lockFile)}` };
}

function listsEncoder(ffmpeg: string, codec: string): boolean {
  const res = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return res.status === 0 && new RegExp(`\\b${codec}\\b`).test(res.stdout ?? '');
}

function oneFrameEncode(ffmpeg: string, plan: EncoderPlan): boolean {
  const res = spawnSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      ...plan.globalArgs,
      '-f',
      'lavfi',
      '-i',
      'color=black:size=256x256:duration=0.1',
      ...plan.codecArgs,
      '-frames:v',
      '1',
      '-f',
      'null',
      '-',
    ],
    { stdio: 'ignore', timeout: 30_000 }
  );
  return res.status === 0;
}

const realFs = {
  exists: existsSync,
  renderNodes: (): string[] => {
    try {
      return readdirSync('/sys/class/drm')
        .filter((n) => n.startsWith('renderD'))
        .sort();
    } catch {
      return [];
    }
  },
  driverOf: (node: string): string | null => {
    try {
      return path.basename(readlinkSync(`/sys/class/drm/${node}/device/driver`));
    } catch {
      return null;
    }
  },
};

export interface ResolvedEncoder extends EncoderPlan {
  requested: VideoEncoderName;
  skipped: string[];
  release: () => void;
}

/** Resolve the encoder for this process with the real probes. ffmpeg-video.ts caches the result. */
export function resolveVideoEncoder(
  ffmpeg: string,
  opts: { env?: Env; contract?: EncoderContract; label?: string; warn?: (l: string) => void } = {}
): ResolvedEncoder {
  const env = opts.env ?? encoderEnv();
  const contract = opts.contract ?? loadEncoderContract();
  const warn = opts.warn ?? ((l: string) => process.stderr.write(`${l}\n`));
  const requested = requestedEncoder(contract, env, warn);
  const device = qsvDevice(contract.encoders.qsv, env, realFs);
  const choice = chooseEncoder(contract, requested, {
    works: (name) =>
      listsEncoder(ffmpeg, contract.encoders[name].codec) &&
      oneFrameEncode(ffmpeg, encoderPlan(contract, name, device)),
    takeGpuLease: () => takeGpuLease(gpuLockFile(contract, env), opts.label ?? DEFAULT_LEASE_LABEL),
  });
  const plan = encoderPlan(contract, choice.encoder, device);
  const detail = choice.skipped.length ? ` (${choice.skipped.join('; ')})` : '';
  warn(
    `[video-encoder] ${choice.encoder}${choice.encoder === 'qsv' ? ` on ${device}` : ''}` +
      `${choice.encoder === 'nvenc' ? ' under the GPU lease' : ''}, requested ${requested}${detail}`
  );
  return { ...plan, requested, skipped: choice.skipped, release: choice.release };
}
