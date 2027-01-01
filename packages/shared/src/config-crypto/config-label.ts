/**
 * Encrypted config names and blinded uniqueness (PLAN-config-modes Design D4).
 *
 * A config's display name is sealed under a key derived from the store CEK, so the server holds
 * ciphertext and learns neither the name nor any equality between teams. Two derived keys, both
 * re-keyed by a CEK change:
 *
 *   labelKey = HKDF-SHA256(CEK, salt = empty, info = 'rediacc-config-label-v1')
 *   blindKey = HKDF-SHA256(CEK, salt = empty, info = 'rediacc-config-name-blind-v1')
 *
 * The sealed label is AES-256-GCM under labelKey with the AAD
 * `'rediacc-config-label-aad-v1' NUL canonical({ storeId, configId, teamId | null })`, so a label
 * moved to another config, team or store does not open. It carries the display form (case kept).
 *
 * The blind is base64url(HMAC-SHA256(blindKey, (teamId or '') NUL normaliseConfigName(name))).
 * Binding the team makes equal names in two teams give unequal blinds. The server enforces one
 * blind per team with a unique index.
 */

import { aesDecryptFromString, aesEncryptToString, importAesKey, toBase64 } from './aes.js';
import { canonicalize } from './canonical.js';
import { cekIkmKey } from './cek-companions.js';
import { HKDF_INFO } from './constants.js';
import { hkdfDeriveRawFromKey } from './hkdf.js';

/** The longest config name, in characters after normalising. */
export const CONFIG_NAME_MAX_LENGTH = 64;

const LABEL_AAD_DOMAIN = new TextEncoder().encode('rediacc-config-label-aad-v1\0');
const EMPTY_SALT = new Uint8Array(0);

/** A config name that is empty or too long after normalising, or a label that did not open. */
export class ConfigLabelError extends Error {
  constructor(
    readonly code: 'name_invalid' | 'label_integrity',
    message: string
  ) {
    super(message);
    this.name = 'ConfigLabelError';
  }
}

/** What a label is sealed for: one config of one store and team. */
export interface ConfigLabelBinding {
  storeId: string;
  configId: string;
  /** The config's team, or null/absent for the org-level config. */
  teamId?: string | null;
}

function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/**
 * The comparison form of a name: Unicode NFKC, case folded (upper then lower, which folds the sharp s
 * and the final sigma that `toLowerCase` alone keeps apart), trimmed, inner whitespace collapsed to
 * one space. Refused (ConfigLabelError `name_invalid`) unless 1 to 64 characters remain.
 */
export function normaliseConfigName(name: string): string {
  const folded = name
    .normalize('NFKC')
    .toUpperCase()
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/\s+/gu, ' ')
    .trim()
    .normalize('NFKC');
  const length = [...folded].length;
  if (length < 1 || length > CONFIG_NAME_MAX_LENGTH) {
    throw new ConfigLabelError(
      'name_invalid',
      `A config name is 1 to ${CONFIG_NAME_MAX_LENGTH} characters (got ${length}).`
    );
  }
  return folded;
}

/** The additional authenticated data of a sealed label. */
export function configLabelAad(binding: ConfigLabelBinding): Uint8Array {
  const body = canonicalize({
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
  });
  const out = new Uint8Array(LABEL_AAD_DOMAIN.byteLength + body.byteLength);
  out.set(LABEL_AAD_DOMAIN, 0);
  out.set(body, LABEL_AAD_DOMAIN.byteLength);
  return out;
}

async function deriveBytes(cek: CryptoKey, info: string): Promise<Uint8Array> {
  return hkdfDeriveRawFromKey(await cekIkmKey(cek), EMPTY_SALT, info);
}

/** Seal the display form of `name` for `binding`: base64(iv + ciphertext). */
export async function sealConfigLabel(
  cek: CryptoKey,
  binding: ConfigLabelBinding,
  name: string
): Promise<string> {
  normaliseConfigName(name);
  const raw = await deriveBytes(cek, HKDF_INFO.CONFIG_LABEL);
  try {
    const key = await importAesKey(raw);
    return await aesEncryptToString(
      key,
      new TextEncoder().encode(name.trim()),
      configLabelAad(binding)
    );
  } finally {
    raw.fill(0);
  }
}

/** Open a sealed label; refuses (`label_integrity`) another config, team, store or CEK. */
export async function openConfigLabel(
  cek: CryptoKey,
  binding: ConfigLabelBinding,
  sealed: string
): Promise<string> {
  const raw = await deriveBytes(cek, HKDF_INFO.CONFIG_LABEL);
  try {
    const key = await importAesKey(raw);
    const plain = await aesDecryptFromString(key, sealed, configLabelAad(binding));
    return new TextDecoder().decode(plain);
  } catch {
    throw new ConfigLabelError(
      'label_integrity',
      'The config label was not sealed for this config, team, store and key.'
    );
  } finally {
    raw.fill(0);
  }
}

/** The blind of a name within one team (null/absent for the org level), base64url. */
export async function configNameBlind(
  cek: CryptoKey,
  teamId: string | null | undefined,
  name: string
): Promise<string> {
  const normalised = normaliseConfigName(name);
  const raw = await deriveBytes(cek, HKDF_INFO.CONFIG_NAME_BLIND);
  try {
    const mac = await crypto.subtle.importKey(
      'raw',
      buf(raw),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const message = new TextEncoder().encode(`${teamId ?? ''}\0${normalised}`);
    const sig = await crypto.subtle.sign('HMAC', mac, buf(message));
    return toBase64(new Uint8Array(sig))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
  } finally {
    raw.fill(0);
  }
}
