/**
 * The machine side of a permanent machine key (PLAN-ai-security-fixes-mobile Design C5; PLAN-config-unlock-security
 * Design E7): the X25519 key file a user's approved `machine-key` slice is sealed to, the open of that slice, and the
 * check loop that runs with no window until a revoke or the slice's expiry.
 */

import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  fromBase64,
  openUnattendedSlice,
  toBase64,
  UnattendedSliceError,
} from '@rediacc/shared/config-crypto';
import { getConfigDir } from '@rediacc/shared/paths';
import { z } from 'zod';
import {
  type HoldStore,
  sliceGone,
  startUnattendedRun,
  UnattendedRefused,
  UnattendedRun,
  type WindowWork,
} from './unattended.js';
import { type ExecutorAccountOptions, fetchSealedMachineKey } from './unattended-account.js';

/** The machine key file: the X25519 pair a `machine-key` slice is sealed to. Mode 0600. */
export interface MachineKeyFile {
  v: 1;
  /** base64 PKCS#8 of the X25519 private key. */
  privateKey: string;
  /** base64 SPKI of the public key; what the owner pastes into the Machine keys card. */
  publicKey: string;
  createdAt: string;
}

/** Where the machine key lives: `REDIACC_MACHINE_KEY_FILE`, else `<config dir>/machine-key.json`. */
export function machineKeyPath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.REDIACC_MACHINE_KEY_FILE?.trim();
  return override ? override : join(getConfigDir(), 'machine-key.json');
}

/**
 * Create the machine's X25519 key pair and write it to `path` (mode 0600). An existing file is kept, never replaced:
 * a new pair would orphan the slice approved for the old one. Answers the file and whether it was made.
 */
export async function createMachineKeyFile(
  path: string,
  now: () => Date = () => new Date()
): Promise<{ file: MachineKeyFile; created: boolean }> {
  const existing = await readMachineKeyFile(path).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  });
  if (existing) return { file: existing, created: false };
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const file: MachineKeyFile = {
    v: 1,
    privateKey: toBase64(pkcs8),
    publicKey: toBase64(spki),
    createdAt: now().toISOString(),
  };
  pkcs8.fill(0);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  // `wx`: a file another process wrote in between is never overwritten.
  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  await chmod(path, 0o600);
  return { file, created: true };
}

const machineKeyFileSchema = z.object({
  v: z.literal(1),
  privateKey: z.string().min(1),
  publicKey: z.string().min(1),
  createdAt: z.string(),
});

export async function readMachineKeyFile(path: string): Promise<MachineKeyFile> {
  return machineKeyFileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}

/** The private half of the machine key, non-extractable once imported. */
export function importMachinePrivateKey(file: MachineKeyFile): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'pkcs8',
    new Uint8Array(fromBase64(file.privateKey)),
    { name: 'X25519' },
    false,
    ['deriveBits']
  );
}

/** The machine key is not for this machine: its public key differs from the one in the key file. */
export const MACHINE_KEY_MISMATCH = 'MACHINE_KEY_MISMATCH';

export interface MachineKeyRunInput {
  account: ExecutorAccountOptions;
  keyId: string;
  /** The org the executor serves; the slice's seal names it. */
  orgId: string;
  file: MachineKeyFile;
  checkIntervalMs: number;
  work: WindowWork;
  holds: HoldStore;
  /** Called once when the run ends: a revoke (410), the slice's expiry, or a stop. */
  onEnd: (reason: 'revoked' | 'stopped') => void;
  start?: (run: UnattendedRun) => () => Promise<void>;
  now?: () => number;
}

/**
 * The machine-key loop: read the machine key and its slice, open the slice with the key file's private key, and run
 * the same check loop and admission as a window with no window. Each check pass reads the machine key again first,
 * which stamps its last use on the account and is how a revoke reaches the machine: a 410 ends the run and drops the
 * payload.
 */
export async function startMachineKeyRun(
  input: MachineKeyRunInput
): Promise<{ run: UnattendedRun; stop: () => Promise<void> }> {
  const now = input.now ?? Date.now;
  const sealed = await fetchSealedMachineKey(input.account, input.keyId);
  if (sealed.publicKey.replace(/\s+/g, '') !== input.file.publicKey) {
    throw new UnattendedRefused(
      `Machine key ${input.keyId} was sealed to another public key than this machine's (${input.file.publicKey.slice(0, 16)}...).`,
      MACHINE_KEY_MISMATCH
    );
  }
  let payload: Awaited<ReturnType<typeof openUnattendedSlice>>;
  try {
    payload = await openUnattendedSlice(
      sealed.slice.sealed,
      await importMachinePrivateKey(input.file),
      {
        sliceId: sealed.slice.id,
        orgId: input.orgId,
        kind: 'machine-key',
        recipientSpki: input.file.publicKey,
        expiresAt: sealed.slice.expiresAt,
        now: now(),
      }
    );
  } catch (error) {
    if (error instanceof UnattendedSliceError)
      throw new UnattendedRefused(error.message, error.code);
    throw error;
  }
  let reason: 'revoked' | 'stopped' = 'stopped';
  let ended = false;
  const run: UnattendedRun = new UnattendedRun({
    mode: 'machine-key',
    payload,
    checkIntervalMs: input.checkIntervalMs,
    deps: {
      runChecks: async (opened) => {
        try {
          await fetchSealedMachineKey(input.account, input.keyId);
          return await input.work.runChecks(opened);
        } catch (error) {
          // The run ends on the 410 (UnattendedRun.tick); the reason it reports is the revoke.
          if (sliceGone(error)) reason = 'revoked';
          throw error;
        }
      },
      applyFix: input.work.applyFix,
      taskRunning: input.work.taskRunning,
      holds: input.holds,
      removeContainer: () => {
        if (!ended) {
          ended = true;
          input.onEnd(reason);
        }
        return Promise.resolve();
      },
      now,
    },
  });
  const stop = (input.start ?? startUnattendedRun)(run);
  return { run, stop };
}
