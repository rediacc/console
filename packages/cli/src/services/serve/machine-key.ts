/**
 * The machine side of a permanent machine key (PLAN-ai-security-fixes-mobile Design C5): the X25519 key file the
 * owner seals the CEK to, the unwrap of the sealed copy, the org's configs opened with that CEK, and the check loop
 * that runs with no window until a revoke.
 */

import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  cekHandoffDecrypt,
  type EncryptedConfigPayload,
  fromBase64,
  importAesKey,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import { decryptConfigPullPayload } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { z } from 'zod';
import {
  bindEffectivePolicy,
  loadEffectivePolicy,
  memoryPolicyHighWater,
  type PolicyHighWater,
  parsePolicyRecordField,
} from '../config/policy-record.js';
import {
  type HoldStore,
  startUnattendedRun,
  UnattendedRefused,
  UnattendedRun,
  type WindowWork,
} from './unattended.js';
import {
  AccountCallError,
  type ExecutorAccountOptions,
  fetchMachineKeyConfigs,
  fetchSealedMachineKey,
  type SealedMachineKey,
} from './unattended-account.js';
import type { OpenedConfig } from './unattended-work.js';

/** Unwrap the owner-sealed CEK copy with the machine's X25519 private key; the raw bytes are zeroed after import. */
export async function openMachineKeyCopy(
  sealed: SealedMachineKey,
  machinePrivateKey: CryptoKey
): Promise<CryptoKey> {
  const raw = await cekHandoffDecrypt(sealed.wrappedCek, machinePrivateKey);
  try {
    return await importAesKey(raw);
  } finally {
    raw.fill(0);
  }
}

/** The machine key file: the X25519 pair the owner's card seals the CEK to. Mode 0600, never the CEK itself. */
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
 * a new pair would orphan the sealed copy the owner made for the old one. Answers the file and whether it was made.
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

/** The machine key's sealed copy is not for this machine: its public key differs from the one in the key file. */
export const MACHINE_KEY_MISMATCH = 'MACHINE_KEY_MISMATCH';

export interface MachineKeyRunInput {
  account: ExecutorAccountOptions;
  keyId: string;
  file: MachineKeyFile;
  checkIntervalMs: number;
  work: WindowWork;
  holds: HoldStore;
  /** Called once when the run ends: a revoke (410) or a stop. */
  onEnd: (reason: 'revoked' | 'stopped') => void;
  start?: (run: UnattendedRun) => () => Promise<void>;
  now?: () => number;
}

/**
 * The machine-key loop: read the owner-sealed copy, open it with the machine's private key
 * ({@link openMachineKeyCopy}), and run the same check loop and admission as a window with no window. Each check
 * pass reads the copy again first, which stamps its last use on the account and is how a revoke reaches the
 * machine: a 410 ends the run and drops the CEK.
 */
export async function startMachineKeyRun(
  input: MachineKeyRunInput
): Promise<{ run: UnattendedRun; stop: () => Promise<void> }> {
  const sealed = await fetchSealedMachineKey(input.account, input.keyId);
  if (sealed.publicKey.replace(/\s+/g, '') !== input.file.publicKey) {
    throw new UnattendedRefused(
      `Machine key ${input.keyId} was sealed to another public key than this machine's (${input.file.publicKey.slice(0, 16)}...).`,
      MACHINE_KEY_MISMATCH
    );
  }
  const cek = await openMachineKeyCopy(sealed, await importMachinePrivateKey(input.file));
  let reason: 'revoked' | 'stopped' = 'stopped';
  let ended = false;
  const run: UnattendedRun = new UnattendedRun({
    mode: 'machine-key',
    cek,
    checkIntervalMs: input.checkIntervalMs,
    deps: {
      runChecks: async (key) => {
        try {
          await fetchSealedMachineKey(input.account, input.keyId);
        } catch (error) {
          if (error instanceof AccountCallError && error.status === 410) {
            reason = 'revoked';
            await run.end();
            return [];
          }
          throw error;
        }
        return input.work.runChecks(key);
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
      ...(input.now ? { now: input.now } : {}),
    },
  });
  const stop = (input.start ?? startUnattendedRun)(run);
  return { run, stop };
}

/**
 * Open every config the machine key serves (`GET /portal/unattended/machine-keys/:id/configs`) with the CEK the key
 * unwrapped, each bound to its store, config and team (the envelope AAD), and each carrying the policy its records
 * give (the config's own and the org-level config's), exactly as the container tier opens a pulled config.
 */
export async function openMachineKeyConfigs(
  account: ExecutorAccountOptions,
  keyId: string,
  cek: CryptoKey,
  highWater: PolicyHighWater = memoryPolicyHighWater()
): Promise<OpenedConfig[]> {
  const served = await fetchMachineKeyConfigs(account, keyId);
  const orgConfigId =
    served.configs.find((c) => c.envelope.teamId === null)?.envelope.configId ?? null;
  const recordOf = (configId: string, teamId: string | null) => {
    const entry = served.configs.find(
      (c) => c.envelope.configId === configId && c.envelope.teamId === teamId
    );
    return Promise.resolve(entry ? parsePolicyRecordField(entry.policy ?? null) : null);
  };
  const opened: OpenedConfig[] = [];
  for (const pulled of served.configs) {
    const { configId, teamId, version } = pulled.envelope;
    const decrypted = await decryptConfigPullPayload(
      {
        envelope: pulled.envelope as unknown as EncryptedConfigPayload['envelope'],
        encryptedBlob: pulled.configData,
        hmac: pulled.hmac ?? null,
      },
      {
        cek,
        sdkDerived: await importAesKey(fromBase64(pulled.sdk_derived)),
        binding: { storeId: served.storeId, configId, teamId },
      }
    );
    const effective = await loadEffectivePolicy({
      storeId: served.storeId,
      config: { configId, teamId },
      pulled: parsePolicyRecordField(pulled.policy ?? null),
      orgConfigId,
      fetchRecord: recordOf,
      key: cek,
      highWater,
    });
    const config = { ...fullConfigToRdcConfig(decrypted), version };
    bindEffectivePolicy(config, effective);
    opened.push({ configId, teamId, config });
  }
  return opened;
}
