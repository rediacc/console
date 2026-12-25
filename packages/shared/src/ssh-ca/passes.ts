/**
 * Pass issuance with an admin-held authority (PLAN-config-unlock-security Design F1).
 *
 * The authority private key is sealed to each owner's and admin's member key, so only an admin's
 * unlocked session can sign. That session pre-signs every member's passes for the org's horizon
 * (1 to 30 days, default 7): one certificate per 8-hour window, the windows aligned to 00:00, 08:00
 * and 16:00 UTC so a second admin signing the same span produces the same windows. Each pass starts
 * 5 minutes early to absorb clock skew. The server releases a pass only to a current member and
 * only inside its window; an admin must sign in at least once per horizon or members run out.
 */

import { type ComparedMemberKey, comparedSpki } from '../config-crypto/compared-key.js';
import { cekHandoffDecrypt, cekHandoffEncrypt } from '../config-crypto/handoff.js';
import { importMemberPublicKey } from '../config-crypto/member-key.js';
import type { CekHandoffBlob } from '../config-crypto/types.js';
import {
  CONSOLE_FORCE_COMMAND,
  DEVICE_FORCE_COMMAND,
  MEMBER_PASS_EXTENSIONS,
  PASS_CLASS_PRINCIPALS,
  type PassKind,
  signCertificate,
} from './certificate.js';
import { exportEd25519Seed, importEd25519Seed, parsePublicKeyLine } from './keys.js';
import { passSourceRanges } from './ranges.js';

export const PASS_LIFETIME_MS = 8 * 60 * 60 * 1000;
export const PASS_EARLY_START_MS = 5 * 60 * 1000;
export const PASS_HORIZON_MIN_DAYS = 1;
export const PASS_HORIZON_MAX_DAYS = 30;
export const PASS_HORIZON_DEFAULT_DAYS = 7;
/** Domain of the binding an authority seal is sealed under (handoff v2). */
export const AUTHORITY_SEAL_BINDING = 'rediacc-ssh-authority-seal-v1';

export interface PassWindow {
  /** The window's aligned start; the certificate is valid from 5 minutes before it. */
  start: Date;
  validAfter: Date;
  validBefore: Date;
}

/** Clamp a horizon to 1..30 days; anything not an integer is the default. */
export function clampHorizonDays(days: unknown): number {
  if (typeof days !== 'number' || !Number.isInteger(days)) return PASS_HORIZON_DEFAULT_DAYS;
  return Math.min(PASS_HORIZON_MAX_DAYS, Math.max(PASS_HORIZON_MIN_DAYS, days));
}

/** The aligned 8-hour windows from the one holding `now` to `now + horizonDays`. */
export function passWindows(now: Date, horizonDays: number): PassWindow[] {
  const horizon = clampHorizonDays(horizonDays);
  const first = Math.floor(now.getTime() / PASS_LIFETIME_MS) * PASS_LIFETIME_MS;
  const end = now.getTime() + horizon * 24 * 60 * 60 * 1000;
  const out: PassWindow[] = [];
  for (let t = first; t < end; t += PASS_LIFETIME_MS) {
    out.push({
      start: new Date(t),
      validAfter: new Date(t - PASS_EARLY_START_MS),
      validBefore: new Date(t + PASS_LIFETIME_MS),
    });
  }
  return out;
}

/** A key a pass is issued for, as the pass server lists it. */
export interface PassKeyToSign {
  passKeyId: string;
  kind: PassKind;
  /** `member:<userId>`, `console:<userId>`, `device:<userId>`, `job:<id>` or `agent:<id>`. */
  principal: string;
  publicKey: string;
  forceCommand?: string | null;
  /** The ranges of the key's class as the pass server lists them; overrides the input's, except for a device key, which never carries a range. */
  sourceRanges?: readonly string[] | null;
}

/**
 * The forced command a pass of `kind` carries: none for a member, the key's own for a job or agent
 * (required), the renet entry for a console pass and `false` for a device certificate.
 */
export function passForceCommand(kind: PassKind, keyCommand?: string | null): string | undefined {
  switch (kind) {
    case 'member':
      return undefined;
    case 'console':
      return CONSOLE_FORCE_COMMAND;
    case 'device':
      return DEVICE_FORCE_COMMAND;
    default:
      if (!keyCommand) throw new Error(`a ${kind} pass needs a forced command`);
      return keyCommand;
  }
}

/** The extensions a pass of `kind` grants: a terminal and port forwarding for a member, none otherwise. */
export function passExtensions(kind: PassKind): readonly string[] {
  return kind === 'member' ? MEMBER_PASS_EXTENSIONS : [];
}

export interface PresignedPass {
  passKeyId: string;
  serial: number;
  keyId: string;
  validAfter: string;
  validBefore: string;
  certificate: string;
}

export interface PresignInput {
  authorityPrivateKey: CryptoKey;
  authorityPublicKey: Uint8Array;
  /** The organization's ranges (member, job and agent passes). */
  sourceRanges?: readonly string[] | null;
  /** The hosted executor's ranges (console passes). */
  consoleSourceRanges?: readonly string[] | null;
  keys: readonly PassKeyToSign[];
  windows: readonly PassWindow[];
}

/** A random serial from 1 to 2^53 - 1, so it survives a JSON number and an SQLite integer intact. */
function randomSerial(): number {
  const b = crypto.getRandomValues(new Uint32Array(2));
  // 21 random high bits and 32 low ones fill 0 to 2^53 - 1; a zero serial (odds 2^-53) becomes 1.
  return (b[0] & 0x1f_ffff) * 0x1_0000_0000 + b[1] || 1;
}

async function presignForKey(input: PresignInput, key: PassKeyToSign): Promise<PresignedPass[]> {
  if (!key.principal.startsWith(`${key.kind}:`)) {
    throw new Error(
      `a ${key.kind} pass names a ${key.kind}:<id> principal, not "${key.principal}"`
    );
  }
  const subject = parsePublicKeyLine(key.publicKey);
  const forced = passForceCommand(key.kind, key.forceCommand);
  // A device certificate carries no range whatever the pass server lists for the key.
  const ranges =
    key.kind !== 'device' && key.sourceRanges
      ? [...key.sourceRanges]
      : passSourceRanges(key.kind, input);
  if (key.kind === 'console' && ranges.length === 0) {
    throw new Error('a console pass needs the executor source ranges');
  }
  const out: PresignedPass[] = [];
  for (const w of input.windows) {
    const serial = randomSerial();
    const keyId = `${key.principal}#${serial}`;
    const certificate = await signCertificate({
      authorityPrivateKey: input.authorityPrivateKey,
      authorityPublicKey: input.authorityPublicKey,
      subjectPublicKey: subject,
      serial: BigInt(serial),
      keyId,
      principals: [key.principal, PASS_CLASS_PRINCIPALS[key.kind]],
      validAfter: w.validAfter,
      validBefore: w.validBefore,
      sourceAddress: ranges,
      forceCommand: forced,
      extensions: passExtensions(key.kind),
    });
    out.push({
      passKeyId: key.passKeyId,
      serial,
      keyId,
      validAfter: w.validAfter.toISOString(),
      validBefore: w.validBefore.toISOString(),
      certificate,
    });
  }
  return out;
}

/**
 * Sign one pass per key per window. Member passes may open a terminal and forward ports; job,
 * agent and console passes carry `force-command` and no extension; a device certificate carries
 * `force-command false`, no extension and no range. Each pass carries the ranges of its class. A
 * job or agent key without a forced command, and a console key with no executor range, are refused.
 */
export async function presignPasses(input: PresignInput): Promise<PresignedPass[]> {
  const out: PresignedPass[] = [];
  for (const key of input.keys) out.push(...(await presignForKey(input, key)));
  return out;
}

export interface AuthoritySealContext {
  storeId: string;
  /** The admin the seal is for. */
  userId: string;
  authorityGeneration: number;
  memberKeyGeneration: number;
}

/** The binding string of an authority seal. */
export function authoritySealBinding(ctx: AuthoritySealContext): string {
  return [
    AUTHORITY_SEAL_BINDING,
    ctx.storeId,
    ctx.userId,
    String(ctx.authorityGeneration),
    String(ctx.memberKeyGeneration),
  ].join('\0');
}

/**
 * Seal the authority's private key (extractable, used once here) to an admin's member key.
 * Returns the JSON text `ssh_authority_wraps.sealed_private_key` stores.
 */
export async function sealAuthorityToAdmin(
  authorityPrivateKey: CryptoKey,
  admin: ComparedMemberKey,
  ctx: AuthoritySealContext
): Promise<string> {
  const seed = await exportEd25519Seed(authorityPrivateKey);
  try {
    const blob = await cekHandoffEncrypt(
      seed,
      await importMemberPublicKey(comparedSpki(admin, ctx.userId)),
      authoritySealBinding(ctx)
    );
    return JSON.stringify(blob);
  } finally {
    seed.fill(0);
  }
}

/** Open an authority seal with the admin's member private key; returns a non-extractable signing key. */
export async function openAuthoritySeal(
  sealed: string,
  memberPrivateKey: CryptoKey,
  ctx: AuthoritySealContext
): Promise<CryptoKey> {
  const seed = await cekHandoffDecrypt(
    JSON.parse(sealed) as CekHandoffBlob,
    memberPrivateKey,
    authoritySealBinding(ctx)
  );
  try {
    return await importEd25519Seed(seed);
  } finally {
    seed.fill(0);
  }
}

/** An admin the authority is sealed to. */
export interface AuthoritySealTarget {
  key: ComparedMemberKey;
  memberKeyGeneration: number;
}

/**
 * Open an authority seal and, in the same step, seal the authority to more admins (a new admin, or
 * one who replaced their member key). The seed exists unwrapped only inside this call. Returns the
 * non-extractable signing key and one seal per target.
 */
export async function resealAuthority(
  sealed: string,
  memberPrivateKey: CryptoKey,
  ctx: AuthoritySealContext,
  targets: readonly AuthoritySealTarget[]
): Promise<{
  signer: CryptoKey;
  seals: { userId: string; memberKeyGeneration: number; sealedPrivateKey: string }[];
}> {
  const seed = await cekHandoffDecrypt(
    JSON.parse(sealed) as CekHandoffBlob,
    memberPrivateKey,
    authoritySealBinding(ctx)
  );
  try {
    const seals = [];
    for (const t of targets) {
      const blob = await cekHandoffEncrypt(
        seed,
        await importMemberPublicKey(comparedSpki(t.key, t.key.userId)),
        authoritySealBinding({
          storeId: ctx.storeId,
          userId: t.key.userId,
          authorityGeneration: ctx.authorityGeneration,
          memberKeyGeneration: t.memberKeyGeneration,
        })
      );
      seals.push({
        userId: t.key.userId,
        memberKeyGeneration: t.memberKeyGeneration,
        sealedPrivateKey: JSON.stringify(blob),
      });
    }
    return { signer: await importEd25519Seed(seed), seals };
  } finally {
    seed.fill(0);
  }
}
